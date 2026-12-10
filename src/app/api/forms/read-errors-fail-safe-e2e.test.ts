import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import PRODUCTION_FLAGS from "@/config/production-flags.json";
import { fakeSupabase, type FakeStore } from "@/test/fake-supabase";
import type { AccessScope } from "@/types";

/**
 * ============================================================================
 * A FAILED READ IS NEVER "NOBODY" OR "NOTHING ON FILE" (silent-failure audit, 29 Nov 2026, findings 4 and 6)
 * ============================================================================
 *
 * The audit, in its words:
 *
 *   4. "HR approval fails open on a transient read error. `listHrApprovers()` swallows every error and returns `[]`
 *      ... A Corrective Action is finalized directly, without HR ... the creator's save releases the pending form back
 *      to a draft ... One Supabase blip ... is enough to finalize a CA past HR. It should fail closed: refuse with
 *      "couldn't check HR approval, try again"."
 *   6. "a Forms Register read failure becomes "No prior actions found" on a finalized CA ... So a transient read error
 *      ends up as a false statement in a frozen HR record, and the CA level can be chosen too low."
 *
 * Production's flags (`production-flags.json`), the real routes (POST /api/forms/instances, PATCH and POST and GET
 * /api/forms/instances/[id]) and the real readers; only the identity provider and the database are stand-ins (the
 * forms suite's in-memory Supabase). A read is made to fail on purpose: every query on `form_hr_approvers` (the
 * approver list), or every read of the Forms Register by an employee's name (the forms on file). Invented people,
 * store and employee only.
 */

const store: FakeStore = {
  form_instances: [],
  form_instance_values: [],
  form_instance_events: [],
  form_template_versions: [],
  form_templates: [],
  form_template_current: [],
  form_template_assets: [],
};
const extra = store as unknown as Record<string, Record<string, unknown>[]>;

const STORE: AccessScope = { level: "location", primaryAreaId: "loc-0310", alsoCoversAreaIds: [] };
const GLOBAL: AccessScope = { level: "global", primaryAreaId: null, alsoCoversAreaIds: [] };
const PEOPLE = {
  manager: { subject: "lm-orrin-vasquel", email: "orrin.vasquel@example.test", displayName: "Orrin Vasquel", role: "location_manager", scope: STORE },
  hr: { subject: "hr-delphine-arkwright", email: "delphine.arkwright@example.test", displayName: "Delphine Arkwright", role: "district_manager", scope: GLOBAL },
} as const;
type Who = keyof typeof PEOPLE;
const EMPLOYEE = "Tamsin Quellwood";

const state = vi.hoisted(() => ({ who: "manager" as string }));
/** The read made to fail: the approver list, or the Forms Register read by an employee's name. */
const faults = vi.hoisted(() => ({ approvers: false, formsOnFile: false }));

/**
 * A query that answers `{ data: null, error }` however it is chained, as PostgREST does when the database is briefly
 * unavailable. `fails` decides per query (the table, and every `.or()` filter so far).
 */
function withFailingReads<T extends object>(client: T): T {
  return new Proxy(client, {
    get(target, prop, receiver) {
      const value = Reflect.get(target, prop, receiver);
      if (prop !== "from" || typeof value !== "function") return value;
      return (table: string) => {
        const query = (value as (name: string) => object).call(target, table);
        let failed = table === "form_hr_approvers" && faults.approvers;
        const wrapped: object = new Proxy(query, {
          get(inner, key) {
            const member = Reflect.get(inner, key, inner);
            if (key === "then") {
              if (!failed) return (member as (...args: unknown[]) => unknown).bind(inner);
              return (onfulfilled?: (value: unknown) => unknown, onrejected?: (reason: unknown) => unknown) =>
                Promise.resolve({ data: null, error: { message: "test fault: the database is unavailable" } }).then(onfulfilled, onrejected);
            }
            if (typeof member !== "function") return member;
            return (...args: unknown[]) => {
              // The Forms Register read by name (`listInstances` with employeeNameWords): an `.or()` on employee_name.
              if (key === "or" && table === "form_instance_overview" && faults.formsOnFile && String(args[0]).includes("employee_name")) failed = true;
              const result = (member as (...a: unknown[]) => unknown).apply(inner, args);
              return result === inner ? wrapped : result;
            };
          },
        });
        return wrapped;
      };
    },
  });
}

vi.mock("@/lib/supabase/server", () => ({ getSupabaseAdmin: () => withFailingReads(fakeSupabase(store)) }));

vi.mock("@/lib/api/respond", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/respond")>();
  return { ...actual, assertLiveMode: () => {}, assertNoConfigurationProblems: () => {}, assertWithinRateLimit: () => {} };
});

function identityOf(who: string) {
  const person = PEOPLE[who as Who];
  return { subject: person.subject, email: person.email, displayName: person.displayName, role: person.role, scope: person.scope, verified: true };
}

vi.mock("@/lib/auth/server", async () => {
  const { AuthError } = await import("@/lib/auth/types");
  const { DEFAULT_PERMISSION_MATRIX, hasPermission } = await import("@/lib/permissions");
  return {
    authorizeRequest: async (_request: Request, permission: string) => {
      const identity = identityOf(state.who);
      if (!hasPermission(DEFAULT_PERMISSION_MATRIX, identity.role as never, permission as never)) {
        throw new AuthError("forbidden", "Your role does not have permission to do that.");
      }
      return { identity, permission, provider: "supabase" };
    },
  };
});

/* Production's flags. */
const PRODUCTION = [...PRODUCTION_FLAGS.on, ...PRODUCTION_FLAGS.assumedOn];
const SAVED = new Map([...PRODUCTION, ...PRODUCTION_FLAGS.off].map((name) => [name, process.env[name]] as const));
for (const name of PRODUCTION) process.env[name] = "true";
for (const name of PRODUCTION_FLAGS.off) delete process.env[name];
process.env.NEXT_PUBLIC_DEMO_MODE = "false";
afterAll(() => {
  for (const [name, value] of SAVED) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});

const { ensureTemplateLibrary } = await import("@/lib/forms/repository");
const { loadInstance, saveInstanceValues, finalizeInstance, HeldForHrError } = await import("@/lib/forms/instances");
const { blocksForVariant, parseFormDocument } = await import("@/lib/forms/document");
const { HR_APPROVAL_UNCHECKED, hrApprovalViewFor } = await import("@/lib/forms/hr-approval");
const { hrHoldLive, readHrApprovers } = await import("@/lib/forms/hr-approval-approvers");
const { NO_PRIOR_ACTIONS_FOUND, PRIOR_ACTIONS_KEY } = await import("@/lib/forms/prior-actions");
const { REQUIRED_FIELDS_BLANK } = await import("@/lib/forms/required-fields");
const { runHrReminders } = await import("@/lib/forms/hr-approval-reminders");
const { hrQueueForPartner } = await import("@/lib/partner/sibling-hr-queue");
const instancesRoute = await import("./instances/route");
const instanceRoute = await import("./instances/[id]/route");

function joinOverview() {
  for (const row of store.form_instances ?? []) {
    const template = store.form_templates!.find((entry) => entry.id === row.template_id);
    const version = store.form_template_versions.find((entry) => entry.id === row.template_version_id);
    if (!template && row.template_name) continue;
    Object.assign(row, { template_key: template?.key, template_name: template?.name, layout_family: template?.layout_family, template_version: version?.version });
    if (typeof row.employee_name === "string") Object.assign(row, { employee_name_folded: row.employee_name.toLowerCase() });
  }
}

async function as<T>(who: Who, run: () => Promise<T>): Promise<T> {
  const before = state.who;
  state.who = who;
  try {
    return await run();
  } finally {
    state.who = before;
  }
}

async function send(who: Who, id: string, method: "POST" | "PATCH" | "GET", body?: unknown) {
  return as(who, async () => {
    const request = new Request(`https://app.test/api/forms/instances/${id}`, {
      method,
      ...(body === undefined ? {} : { body: JSON.stringify(body), headers: { "content-type": "application/json" } }),
    });
    const handler = method === "POST" ? instanceRoute.POST : method === "PATCH" ? instanceRoute.PATCH : instanceRoute.GET;
    const response = await handler(request, { params: Promise.resolve({ id }) });
    joinOverview();
    return { status: response.status, body: (await response.json()) as Record<string, unknown> & { error?: string; code?: string; missing?: { key: string }[] } };
  });
}

/** The manager files a Corrective Action Form through the route, the way the forms page does. */
async function fileCorrectiveAction(): Promise<string> {
  const created = await as("manager", async () => {
    const response = await instancesRoute.POST(
      new Request("https://app.test/api/forms/instances", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          templateKey: "dpoa",
          employeeName: EMPLOYEE,
          employeeRole: "Team Member",
          locationId: "loc-0310",
          locationName: "Example Store North",
          source: "manual",
          formDate: "2026-11-25",
        }),
      }),
    );
    joinOverview();
    return { status: response.status, body: (await response.json()) as { instance?: { id: string }; error?: string } };
  });
  expect(created.status, created.body.error).toBeLessThan(300);
  return created.body.instance!.id;
}

/** Every line the manager fills before Finalize, Prior actions left blank (nothing stated, as a first CA's is). */
async function fillAllButPriorActions(id: string) {
  const loaded = await loadInstance(id);
  const values: Record<string, string> = {};
  const checked: Record<string, string[]> = {};
  const fill = (field: { key: string; input: string; responsibility: string }) => {
    if (["manual", "employee", "signature"].includes(field.responsibility) || field.key === PRIOR_ACTIONS_KEY) return;
    values[field.key] = field.input === "date" ? "2026-11-20" : "Arrived 40 minutes late for the opening shift.";
  };
  for (const block of blocksForVariant(parseFormDocument(loaded!.version.document), loaded!.instance.variantKey)) {
    if (block.kind === "field") fill(block.field);
    else if (block.kind === "field_row") block.fields.forEach(fill);
    else if (block.kind === "checkbox_group" && !["manual", "employee", "signature"].includes(block.responsibility)) checked[block.key] = [block.options[0]!.key];
  }
  const saved = await send("manager", id, "PATCH", { values, checked });
  expect(saved.status, saved.body.error).toBe(200);
}

const priorActionsOf = async (id: string) => (await loadInstance(id))!.values.find((row) => row.fieldKey === PRIOR_ACTIONS_KEY)?.value ?? "";
const managerActor = { id: PEOPLE.manager.subject, role: "location_manager", verified: true, scope: STORE, visibility: STORE, hrApprover: false } as never;
// Changed on purpose (10 Dec 2026): FOLLOW_UP_DATE_REQUIRED_ENABLED is on in production-flags.json, so the manager
// enters a follow-up date before Finalize, as HR asked (9 Dec 2026); the date is the form's own day, which HR allows.
const FINALIZE = { action: "finalize", followUpDate: "2026-11-25", acknowledgeUnverifiedPolicy: true };

beforeEach(async () => {
  for (const key of Object.keys(store) as (keyof FakeStore)[]) store[key] = [];
  extra.form_hr_approvers = [{ app_user_id: PEOPLE.hr.subject, revoked_at: null }];
  extra.form_hr_approval_events = [];
  extra.app_notifications = [];
  extra.app_users = Object.values(PEOPLE).map((p) => ({ id: p.subject, email: p.email, display_name: p.displayName, status: "active" }));
  await ensureTemplateLibrary("system");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  faults.approvers = false;
  faults.formsOnFile = false;
  vi.restoreAllMocks();
});

describe("finding 4: the HR approver list cannot be read", () => {
  it("production has the HR approval step and every-field-required on", () => {
    expect(PRODUCTION).toEqual(expect.arrayContaining(["FORMS_HR_APPROVAL_ENABLED", "ALL_FIELDS_REQUIRED_ENABLED"]));
  });

  it("the read says it failed, logged, never an empty list", async () => {
    faults.approvers = true;
    expect(await readHrApprovers()).toEqual({ status: "failed" });
    expect(String(vi.mocked(console.error).mock.calls.at(-1)?.[0])).toContain('"event":"hr_approval.approvers_read_failed"');
  });

  it('Finalize does not go past HR: 503, "I couldn\'t check HR approval just now, so the form wasn\'t finalized. Please try again in a moment.", and the form stays a draft', async () => {
    const id = await fileCorrectiveAction();
    await fillAllButPriorActions(id);
    faults.approvers = true;
    const refused = await send("manager", id, "POST", FINALIZE);
    expect(refused.status).toBe(503);
    expect(refused.body.error).toBe("I couldn't check HR approval just now, so the form wasn't finalized. Please try again in a moment.");
    expect(refused.body.error).toBe(HR_APPROVAL_UNCHECKED);
    expect(refused.body.code).toBe("hr_approval_unchecked");
    const after = (await loadInstance(id))!.instance;
    expect(after.status).toBe("draft");
    expect(after.hrApprovalState ?? null).toBeNull();
  });

  it("the card still opens while the list cannot be read (without the send-for-approval label)", async () => {
    const id = await fileCorrectiveAction();
    faults.approvers = true;
    const opened = await send("manager", id, "GET");
    expect(opened.status, opened.body.error).toBe(200);
    expect(opened.body.finalizeToHr).toBeUndefined();
  });

  it("control: with the list read, the same Finalize sends the form to HR, exactly as before", async () => {
    const id = await fileCorrectiveAction();
    await fillAllButPriorActions(id);
    const sent = await send("manager", id, "POST", FINALIZE);
    expect(sent.status, sent.body.error).toBe(200);
    expect(sent.body.sentToHr).toBe(true);
    expect((await loadInstance(id))!.instance.hrApprovalState).toBe("pending");
  });

  it("control: with the list read and nobody on it, Finalize finalizes, exactly as before", async () => {
    extra.form_hr_approvers = [];
    const id = await fileCorrectiveAction();
    await fillAllButPriorActions(id);
    const finalized = await send("manager", id, "POST", FINALIZE);
    expect(finalized.status, finalized.body.error).toBe(200);
    expect(finalized.body.sentToHr).toBeUndefined();
    expect((await loadInstance(id))!.instance.status).toBe("finalized");
  });

  it("HR's 6 AM reminder run fails, never \"sent\" to nobody", async () => {
    faults.approvers = true;
    // Wednesday 25 Nov 2026, 12:05 UTC: 6:05 AM Central, the run that sends.
    /*
     * Changed on purpose when main's ops alerts (#1253) were merged in: the run no longer throws, it returns `failed`
     * with approvers_unreadable (the cron still answers 500) and tells the owner through notifyOps, as every other
     * reminder failure does. Still never "sent" to nobody.
     */
    const outcome = await runHrReminders(new Date("2026-11-25T12:05:00Z"));
    expect(outcome).toMatchObject({ status: "failed", reminded: 0, failures: { approvers_unreadable: 1 } });
    expect(outcome.status).not.toBe("sent");
    const lines = vi.mocked(console.error).mock.calls.map((call) => String(call[0]));
    expect(lines.some((line) => line.includes('"event":"ops.alert"') && line.includes('"kind":"hr_approval_reminder_failed"'))).toBe(true);
    expect(extra.form_hr_reminder_sends ?? []).toEqual([]);
  });

  it("the sibling app's HR tab is told the queue is unavailable, never \"not an approver\"", async () => {
    faults.approvers = true;
    await expect(hrQueueForPartner(PEOPLE.hr.email)).rejects.toThrow(/could not read the HR approvers/i);
  });

  it("control: the list read, the sibling app's HR tab answers as before", async () => {
    expect((await hrQueueForPartner(PEOPLE.hr.email)).approver).toBe(true);
    expect((await hrQueueForPartner(PEOPLE.manager.email)).approver).toBe(false);
  });

  describe("a form already waiting for HR", () => {
    async function heldForm(): Promise<string> {
      const id = await fileCorrectiveAction();
      await fillAllButPriorActions(id);
      const sent = await send("manager", id, "POST", FINALIZE);
      expect(sent.body.sentToHr).toBe(true);
      faults.approvers = true;
      return id;
    }

    it("stays held: the hold is live while the list cannot be read", async () => {
      await heldForm();
      expect(await hrHoldLive()).toBe(true);
    });

    it("a save outside the HR edit path is refused, never released back to a draft", async () => {
      const id = await heldForm();
      await expect(saveInstanceValues(id, { values: { action_plan: "Changed." }, checked: {} }, PEOPLE.manager.subject)).rejects.toBeInstanceOf(HeldForHrError);
      expect((await loadInstance(id))!.instance.hrApprovalState).toBe("pending");
    });

    it("its creator's Finalize is refused, and it is still with HR", async () => {
      const id = await heldForm();
      const refused = await send("manager", id, "POST", FINALIZE);
      expect(refused.status).toBe(503);
      await expect(finalizeInstance(id, PEOPLE.manager.subject, null, { acknowledgeUnverifiedPolicy: true, reader: managerActor })).rejects.toBeInstanceOf(HeldForHrError);
      const after = (await loadInstance(id))!.instance;
      expect([after.status, after.hrApprovalState]).toEqual(["draft", "pending"]);
    });

    it("the approval panel does not call it released", async () => {
      const id = await heldForm();
      const view = await hrApprovalViewFor(managerActor, (await loadInstance(id))!.instance);
      expect(view?.released).toBe(false);
    });

    it("control: with the last approver revoked (the list read, nobody on it), the hold is released, exactly as before", async () => {
      const id = await heldForm();
      faults.approvers = false;
      extra.form_hr_approvers = [];
      expect(await hrHoldLive()).toBe(false);
      await saveInstanceValues(id, { values: { action_plan: "Changed." }, checked: {} }, PEOPLE.manager.subject);
      expect((await loadInstance(id))!.instance.hrApprovalState ?? null).toBeNull();
    });
  });
});

describe("finding 6: the forms on file cannot be read", () => {
  /** HR's list is empty, so the manager's Finalize finalizes the Corrective Action itself (the frozen record). */
  beforeEach(() => {
    extra.form_hr_approvers = [];
  });

  it("Finalize never writes N/A into Prior actions: the box stays blank and the manager is asked to fill it while it is a draft", async () => {
    const id = await fileCorrectiveAction();
    await fillAllButPriorActions(id);
    faults.formsOnFile = true;
    const refused = await send("manager", id, "POST", FINALIZE);
    expect(refused.status).toBe(422);
    expect(refused.body.code).toBe(REQUIRED_FIELDS_BLANK);
    expect(refused.body.missing?.map((field) => field.key)).toEqual([PRIOR_ACTIONS_KEY]);
    expect(await priorActionsOf(id)).toBe("");
    expect(await priorActionsOf(id)).not.toBe(NO_PRIOR_ACTIONS_FOUND);
    expect((await loadInstance(id))!.instance.status).toBe("draft");
    expect(String(vi.mocked(console.error).mock.calls.at(-1)?.[0])).toContain('"event":"prior_forms.read_failed"');
  });

  it("the same at Finalize and send for approval", async () => {
    extra.form_hr_approvers = [{ app_user_id: PEOPLE.hr.subject, revoked_at: null }];
    const id = await fileCorrectiveAction();
    await fillAllButPriorActions(id);
    faults.formsOnFile = true;
    const refused = await send("manager", id, "POST", FINALIZE);
    expect(refused.status).toBe(422);
    expect(await priorActionsOf(id)).toBe("");
    expect((await loadInstance(id))!.instance.hrApprovalState ?? null).toBeNull();
  });

  it("control: read, and nothing on file for this person: N/A, exactly as before", async () => {
    const id = await fileCorrectiveAction();
    await fillAllButPriorActions(id);
    const finalized = await send("manager", id, "POST", FINALIZE);
    expect(finalized.status, finalized.body.error).toBe(200);
    expect(await priorActionsOf(id)).toBe(NO_PRIOR_ACTIONS_FOUND);
  });

  it("read, and a Corrective Action on file for this person at this store: never N/A over it", async () => {
    const earlier = await fileCorrectiveAction();
    store.form_instances.find((row) => row.id === earlier)!.status = "finalized";
    store.form_instances.find((row) => row.id === earlier)!.form_date = "2026-10-02";
    joinOverview();
    const id = await fileCorrectiveAction();
    await fillAllButPriorActions(id);
    const refused = await send("manager", id, "POST", FINALIZE);
    expect(refused.status).toBe(422);
    expect(await priorActionsOf(id)).toBe("");
  });
});
