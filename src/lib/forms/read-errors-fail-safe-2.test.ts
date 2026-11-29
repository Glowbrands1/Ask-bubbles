import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fakeSupabase, type FakeStore } from "@/test/fake-supabase";

/**
 * ============================================================================
 * A FAILED READ IS NEVER "NOTHING THERE" (silent-failure audits, 29 Nov 2026; the second pull request)
 * ============================================================================
 *
 * The audits' findings, each made to happen here by failing one read on purpose (the in-memory Supabase answering an
 * error for one table, as PostgREST does when the database is briefly unavailable), each with a control that reads:
 *
 *   - "The "same incident already on file" guard fails open ... A second CA for the same incident is created."
 *   - "Form visibility shrinks silently on a read error ... the person can't tell it apart from "no forms"."
 *   - "`accountEmail` ... returns `null` on a read error. The run counts that form as `noRecipient` ... and skips it
 *     with no log."
 *   - "HR's pinned bells fail open ... "Mark all read" or "Clear all" then clears HR's pending requests."
 *   - "The bell disappears on any read error, with no log."
 *
 * Invented people, stores and employees only.
 */

const store = {
  form_instances: [],
  form_instance_values: [],
  form_instance_events: [],
  form_template_versions: [],
  form_templates: [],
  form_template_current: [],
  form_template_assets: [],
  app_notifications: [],
  app_users: [],
  forms_all_store_access: [],
  employee_access_preview: [],
  employee_location_affiliations: [],
  woven_location_map: [],
} as unknown as FakeStore & Record<string, Record<string, unknown>[]>;

/** The tables whose every query answers an error while listed. */
const faults = vi.hoisted(() => ({ tables: new Set<string>() }));

function failing(query: object): object {
  const wrapped: object = new Proxy(query, {
    get(inner, key) {
      const member = Reflect.get(inner, key, inner);
      if (key === "then") {
        return (onfulfilled?: (value: unknown) => unknown, onrejected?: (reason: unknown) => unknown) =>
          Promise.resolve({ data: null, error: { message: "test fault: the database is unavailable" }, count: null }).then(onfulfilled, onrejected);
      }
      if (typeof member !== "function") return member;
      return (...args: unknown[]) => {
        const result = (member as (...a: unknown[]) => unknown).apply(inner, args);
        return result === inner ? wrapped : result;
      };
    },
  });
  return wrapped;
}

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  getSupabaseAdmin: () => {
    const client = fakeSupabase(store);
    return new Proxy(client, {
      get(target, prop, receiver) {
        const value = Reflect.get(target, prop, receiver);
        if (prop !== "from" || typeof value !== "function") return value;
        return (table: string) => {
          const query = (value as (name: string) => object).call(target, table);
          return faults.tables.has(table) ? failing(query) : query;
        };
      },
    });
  },
}));

const { formsOnFileSameDay, sameDayUncheckedMessage } = await import("./same-incident");
const { resolveFormsVisibility, resolveFormsVisibilityChecked } = await import("./forms-visibility");
const { lookUpPriorFormsOnFile } = await import("./prior-forms");
const { renderFormRecordsBlock, FORM_RECORDS_INCOMPLETE_RULE } = await import("./chat-form-records");
const { readAccountEmail } = await import("./hr-approval-approvers");
const { followUpEmailOf, runFollowUpNotices, RecipientUnreadError } = await import("./follow-up-notices");
const { pinnedIds, PinnedUnreadableError } = await import("@/lib/notifications/pinned");
const { dismissNotifications, listNotifications, markNotificationsRead } = await import("@/lib/notifications/repository");
const { bellFor } = await import("@/lib/notifications/bell-for");

const STORE_A = "loc-0410";
const manager = { id: "lm-quillon-ashby", role: "location_manager", verified: true, scope: { level: "location", primaryAreaId: STORE_A, alsoCoversAreaIds: [] }, visibility: { level: "location", primaryAreaId: STORE_A, alsoCoversAreaIds: [] }, hrApprover: false } as never;
const errors = () => vi.mocked(console.error).mock.calls.map((call) => String(call[0])).join("\n");

beforeEach(() => {
  for (const key of Object.keys(store)) store[key] = [];
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  faults.tables.clear();
  vi.restoreAllMocks();
});

describe('"The same incident already on file guard fails open"', () => {
  const sameDay = { nameWords: ["sorrel", "vantreece"], isPerson: (name: string) => /sorrel vantreece/i.test(name), templateKey: "dpoa", formDate: "2026-11-18" };

  it("a failed read is null (not checked), logged, never an empty list", async () => {
    faults.tables.add("form_instance_overview");
    expect(await formsOnFileSameDay(manager, sameDay)).toBeNull();
    expect(errors()).toContain('"event":"same_incident.read_failed"');
    expect(sameDayUncheckedMessage("Sorrel", "Corrective Action Form")).toBe(
      "I couldn't check whether Sorrel already has a Corrective Action for that date, so nothing was created. Please try again in a moment.",
    );
  });

  it("a reader whose store list could not all be read is not checked either", async () => {
    expect(await formsOnFileSameDay({ ...(manager as object), visibilityIncomplete: true } as never, sameDay)).toBeNull();
  });

  it("control: read, nothing that day: an empty list, exactly as before", async () => {
    expect(await formsOnFileSameDay(manager, sameDay)).toEqual([]);
  });
});

describe('"Form visibility shrinks silently on a read error"', () => {
  const identity = { subject: "lm-quillon-ashby", role: "location_manager" as const, scope: { level: "global" as const, primaryAreaId: null, alsoCoversAreaIds: [] } };

  beforeEach(() => {
    store.employee_access_preview.push({ app_user_id: "lm-quillon-ashby", employee_id: "emp-77", mapped_primary_location_id: STORE_A });
  });

  it("a failed Woven lookup is still less access, but said: incomplete, logged", async () => {
    faults.tables.add("employee_access_preview");
    const checked = await resolveFormsVisibilityChecked(identity);
    expect(checked.incomplete).toBe(true);
    expect(checked.scope).toEqual({ level: "location", primaryAreaId: null, alsoCoversAreaIds: [] });
    expect(errors()).toContain('"event":"forms_visibility.read_failed"');
  });

  it("a failed designation lookup is said the same way", async () => {
    faults.tables.add("forms_all_store_access");
    expect((await resolveFormsVisibilityChecked(identity)).incomplete).toBe(true);
  });

  it("the forms on file read under an incomplete store list is a failed lookup, never none on file", async () => {
    const lookup = await lookUpPriorFormsOnFile({ actor: { ...(manager as object), visibilityIncomplete: true } as never, employeeName: "Sorrel Vantreece", locationId: STORE_A });
    expect(lookup).toEqual({ status: "failed" });
  });

  it("the chat's forms-on-file block says the list may be missing forms", () => {
    const block = renderFormRecordsBlock({ visibility: { level: "location", primaryAreaId: STORE_A, alsoCoversAreaIds: [] }, words: ["sorrel"], matches: { named: [], possible: [] }, recent: [], today: "2026-11-29", incomplete: true });
    expect(block).toContain(FORM_RECORDS_INCOMPLETE_RULE);
    expect(FORM_RECORDS_INCOMPLETE_RULE).toMatch(/could not be checked just now, so this list may be missing forms/);
  });

  it("control: every lookup read: the same scope as before, not incomplete", async () => {
    const checked = await resolveFormsVisibilityChecked(identity);
    expect(checked).toEqual({ scope: { level: "location", primaryAreaId: STORE_A, alsoCoversAreaIds: [] }, incomplete: false });
    expect(await resolveFormsVisibility(identity)).toEqual(checked.scope);
    const block = renderFormRecordsBlock({ visibility: checked.scope, words: ["sorrel"], matches: { named: [], possible: [] }, recent: [], today: "2026-11-29" });
    expect(block).not.toContain(FORM_RECORDS_INCOMPLETE_RULE);
  });
});

describe('"accountEmail returns null on a read error ... counts that form as noRecipient and skips it with no log"', () => {
  const NOW = new Date("2026-11-26T18:00:00Z");
  const due = { id: "f-1", employeeName: "Marlo Quint", templateShortName: "Corrective Action", locationName: null, locationId: null, createdBy: "manager-1", status: "finalized", followUpDate: "2026-11-26", followedUpAt: null } as never;

  it("the email read says it failed, logged", async () => {
    faults.tables.add("app_users");
    expect(await readAccountEmail("manager-1")).toEqual({ status: "failed" });
    expect(errors()).toContain('"event":"account_email.read_failed"');
    await expect(followUpEmailOf("manager-1")).rejects.toBeInstanceOf(RecipientUnreadError);
  });

  it("the follow-up run counts it as unread, never noRecipient, and claims nothing, so the next run sends it", async () => {
    faults.tables.add("app_users");
    const claim = vi.fn(async () => true);
    const ring = vi.fn(async () => {});
    const outcome = await runFollowUpNotices(NOW, { list: async () => [due], claim, emailOf: followUpEmailOf, ring, excludedNames: new Set() });
    expect(outcome).toMatchObject({ recipientUnread: 1, noRecipient: 0, due: 0 });
    expect(claim).not.toHaveBeenCalled();
    expect(ring).not.toHaveBeenCalled();
  });

  it("control: read, with an email: the bell rings, exactly as before", async () => {
    store.app_users.push({ id: "manager-1", email: "Manager@Example.test", status: "active" });
    const ring = vi.fn(async () => {});
    const outcome = await runFollowUpNotices(NOW, { list: async () => [due], claim: async () => true, emailOf: followUpEmailOf, ring, excludedNames: new Set() });
    expect(outcome).toMatchObject({ due: 1, recipientUnread: 0, noRecipient: 0 });
    expect(ring).toHaveBeenCalledWith([expect.objectContaining({ recipientEmail: "manager@example.test" })]);
  });

  it("control: read, and the account has no email: noRecipient, as before", async () => {
    store.app_users.push({ id: "manager-1", email: null, status: "active" });
    const outcome = await runFollowUpNotices(NOW, { list: async () => [due], claim: async () => true, emailOf: followUpEmailOf, ring: async () => {}, excludedNames: new Set() });
    expect(outcome).toMatchObject({ noRecipient: 1, recipientUnread: 0 });
  });
});

describe('"HR\'s pinned bells fail open ... Mark all read or Clear all then clears HR\'s pending requests"', () => {
  const FORM = "11111111-2222-4333-8444-555555555555";
  const HR = "hr.wrenna@example.test";
  const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const request = { id: ID(1), recipient_email: HR, kind: "form_hr_approval_request", title: "A form is waiting for your approval", body: "Corrective Action Form for Pell Hargrove.", href: `/forms/hr-approval/${FORM}`, created_at: "2026-11-24T08:00:00Z", read_at: null };
  const other = { ...request, id: ID(2), kind: "ai_training_submission", title: "Someone submitted their work", href: null };

  beforeEach(() => {
    store.app_notifications.push({ ...request }, { ...other });
    store.form_instances.push({ id: FORM, status: "draft", hr_approval_state: "pending" });
  });

  it("which are pinned cannot be read: the read throws, logged, never 'nothing pinned'", async () => {
    faults.tables.add("form_instances");
    await expect(pinnedIds([{ id: ID(1), kind: request.kind, href: request.href }])).rejects.toBeInstanceOf(PinnedUnreadableError);
    expect(errors()).toContain('"event":"notifications.pinned_read_failed"');
  });

  it("Clear all and Mark all as read are refused: HR's pending request stays, unread", async () => {
    faults.tables.add("form_instances");
    await expect(dismissNotifications(HR, null)).rejects.toBeInstanceOf(PinnedUnreadableError);
    await expect(markNotificationsRead(HR, null)).rejects.toBeInstanceOf(PinnedUnreadableError);
    expect(store.app_notifications.find((row) => row.id === ID(1))).toMatchObject({ read_at: null });
    expect(store.app_notifications).toHaveLength(2);
  });

  it("the bell's list still opens", async () => {
    faults.tables.add("form_instances");
    expect((await listNotifications(HR)).items.map((item) => item.id).sort()).toEqual([ID(1), ID(2)]);
  });

  it("control: read: Clear all keeps the pinned request and removes the rest, exactly as before", async () => {
    await dismissNotifications(HR, null);
    expect(store.app_notifications.map((row) => row.id)).toEqual([ID(1)]);
  });

  it("a long list of requests is read in parts, never failed", async () => {
    const rows = Array.from({ length: 250 }, (_, n) => ({ id: ID(100 + n), kind: request.kind, href: `/forms/hr-approval/${FORM.slice(0, -3)}${String(n).padStart(3, "0")}` }));
    store.form_instances.push({ id: `${FORM.slice(0, -3)}249`, status: "draft", hr_approval_state: "pending" });
    expect([...(await pinnedIds(rows))]).toEqual([ID(349)]);
  });
});

describe('"The bell disappears on any read error, with no log"', () => {
  it("the bell stays, empty and marked unavailable, and the failure is logged", async () => {
    faults.tables.add("app_notifications");
    expect(await bellFor({ email: "manager@example.test" })).toEqual({ items: [], unread: 0, unavailable: true });
    expect(errors()).toContain('"event":"notifications.bell_read_failed"');
  });

  it("HR's count failing on its own drops only the count", async () => {
    store.app_notifications.push({ id: "00000000-0000-4000-8000-000000000009", recipient_email: "hr@example.test", kind: "x", title: "t", body: "b", href: null, created_at: "2026-11-24T08:00:00Z", read_at: null });
    const bell = await bellFor({ email: "hr@example.test" }, async () => {
      throw new Error("down");
    });
    expect(bell?.items).toHaveLength(1);
    expect(bell?.unavailable).toBeUndefined();
    expect(bell?.waitingHr).toBeUndefined();
    expect(errors()).toContain('"event":"notifications.waiting_hr_read_failed"');
  });

  it("control: read: the bell, exactly as before", async () => {
    expect(await bellFor({ email: "manager@example.test" }, async () => 2)).toEqual({ items: [], unread: 0, waitingHr: 2 });
  });
});
