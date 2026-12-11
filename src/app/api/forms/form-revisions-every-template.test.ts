import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { fakeSupabase, type FakeStore } from "@/test/fake-supabase";

vi.mock("@/config/company/locations", async () =>
  (await import("@/test/fixtures/reference-roster")).referenceRosterModule(),
);

/**
 * ============================================================================
 * EVERY TEMPLATE: FINALIZE, EDIT WITH A REASON, EDIT, FINALIZE AGAIN
 * ============================================================================
 *
 * Port from Ask Sunny. `FORM_REVISIONS_ENABLED` on. Every template the
 * library seeds, the hidden ones (`HIDDEN_TEMPLATE_KEYS`) included, goes through the same lifecycle through the real routes: a manual form
 * is finalized, edited as a revision with a reason, a field the manager may
 * write is changed on the revision, and the revision is finalized. The
 * original keeps every value it was finalized with and is marked `revised`;
 * the revision's `created` event carries the reason and the number 1.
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

vi.mock("@/lib/supabase/server", () => ({ getSupabaseAdmin: () => fakeSupabase(store) }));

vi.mock("@/lib/api/respond", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/respond")>();
  return { ...actual, assertLiveMode: () => {}, assertNoConfigurationProblems: () => {}, assertWithinRateLimit: () => {} };
});

vi.mock("@/lib/auth/server", () => ({
  authorizeRequest: async (_request: Request, permission: string) => ({
    identity: {
      subject: "admin-1",
      email: "admin@example.com",
      displayName: "Admin",
      role: "admin",
      scope: { level: "global", primaryAreaId: null, alsoCoversAreaIds: [] },
      verified: true,
    },
    permission,
    provider: "supabase",
  }),
}));

process.env.NEXT_PUBLIC_DEMO_MODE = "false";

const { ensureTemplateLibrary } = await import("@/lib/forms/repository");
const { TEMPLATE_SEEDS, defaultVariantKey } = await import("@/lib/forms/library");
const { HIDDEN_TEMPLATE_KEYS } = await import("@/config/company/forms/hidden");
const { RETIRED_TEMPLATE_KEYS } = await import("@/config/company/forms/retired");
const { createInstance } = await import("@/lib/forms/instances");
const { blocksForVariant, fieldsForVariant, parseFormDocument } = await import("@/lib/forms/document");
const instancesRoute = await import("./instances/route");
const instanceRoute = await import("./instances/[id]/route");
const { OFFER_LETTER_TEMPLATE_KEYS } = await import("@/lib/forms/offer-letter-library");
const OFFER_LETTER_KEYS = [...OFFER_LETTER_TEMPLATE_KEYS];

function joinedOnRead(): FakeStore["form_instances"] {
  return new Proxy([] as FakeStore["form_instances"], {
    get(target, property, receiver) {
      const value = Reflect.get(target, property, receiver);
      if (typeof property === "string" && /^\d+$/.test(property) && value) {
        const row = value as Record<string, unknown>;
        const template = store.form_templates!.find((entry) => entry.id === row.template_id);
        const version = store.form_template_versions.find((entry) => entry.id === row.template_version_id);
        Object.assign(row, {
          form_date: row.form_date ?? "2026-10-20",
          template_key: template?.key,
          template_name: template?.name,
          template_short_name: template?.short_name,
          layout_family: template?.layout_family,
          template_version: version?.version,
        });
      }
      return value;
    },
  });
}

async function send(method: "POST" | "PATCH" | "GET", url: string, body?: unknown) {
  const request = new Request(`https://app.test${url}`, { method, ...(body ? { body: JSON.stringify(body) } : {}) });
  const id = /^\/api\/forms\/instances\/([^/]+)$/.exec(url)?.[1];
  const context = { params: Promise.resolve({ id: id ?? "" }) };
  const response =
    url === "/api/forms/instances"
      ? await instancesRoute.POST(request)
      : method === "POST"
        ? await instanceRoute.POST(request, context)
        : method === "PATCH"
          ? await instanceRoute.PATCH(request, context)
          : await instanceRoute.GET(request, context);
  const payload = (await response.json()) as Record<string, unknown> & { error?: string };
  expect(response.status, `${method} ${url}: ${payload.error}`).toBe(200);
  return payload;
}

beforeAll(async () => {
  for (const key of Object.keys(store) as (keyof FakeStore)[]) store[key] = [];
  store.form_instances = joinedOnRead();
  process.env.FORM_REVISIONS_ENABLED = "true";
  await ensureTemplateLibrary("system");
});

afterAll(() => {
  delete process.env.FORM_REVISIONS_ENABLED;
});

describe("finalize, revise with a reason, edit and finalize, for every template", () => {
  it("covers the whole seeded library, hidden templates included", () => {
    expect(TEMPLATE_SEEDS.length).toBeGreaterThanOrEqual(10);
    const keys = TEMPLATE_SEEDS.map((seed) => seed.key);
    expect(HIDDEN_TEMPLATE_KEYS.length).toBeGreaterThan(0);
    for (const hidden of HIDDEN_TEMPLATE_KEYS) expect(keys).toContain(hidden);
    // CHANGED ON PURPOSE (Pau, 23 Nov: BCS terms in the forms): the key is back as the Team Member Interview Form, neither hidden nor
    // retired, so it has a seed to walk like any other.
    expect(keys).toContain("tanning-consultant-interview");
    expect(RETIRED_TEMPLATE_KEYS).not.toContain("tanning-consultant-interview");
  });

  it.each(TEMPLATE_SEEDS.map((seed) => seed.key))("%s", async (templateKey) => {
    await walk(templateKey);
  });

  /*
   * OFFER_STORE_CHECK_EARLY_ENABLED (default off; #1279): with it on, an offer letter's store lines are checked at
   * create, save and Finalize. The two letters walk the same lifecycle again with it on.
   */
  it.each(OFFER_LETTER_KEYS)("%s, with OFFER_STORE_CHECK_EARLY_ENABLED on", async (templateKey) => {
    process.env.OFFER_STORE_CHECK_EARLY_ENABLED = "true";
    try {
      await walk(templateKey);
    } finally {
      delete process.env.OFFER_STORE_CHECK_EARLY_ENABLED;
    }
  });
});

async function walk(templateKey: string) {
  /*
   * A HIDDEN TEMPLATE takes no new forms (the create route refuses it), but
   * a form filed before it was hidden is still a record that may need
   * correcting: it is created here the way it was then, and everything
   * after goes through the routes like any other.
   */
  const original = HIDDEN_TEMPLATE_KEYS.includes(templateKey)
    ? (
        await createInstance({
          templateKey,
          variantKey: defaultVariantKey(templateKey),
          employeeName: "Rowan Kestrel",
          locationId: "loc-0310",
          createdBy: "admin-1",
          source: "manual",
        })
      ).id
    : (
        (await send("POST", "/api/forms/instances", {
          templateKey,
          variantKey: defaultVariantKey(templateKey),
          employeeName: "Rowan Kestrel",
          locationId: "loc-0310",
          source: "manual",
        })) as { instance: { id: string } }
      ).instance.id;

  const loaded = (await send("GET", `/api/forms/instances/${original}`)) as {
    instance: { variantKey: string | null };
    version: { document: unknown };
  };
  const field = fieldsForVariant(parseFormDocument(loaded.version.document), loaded.instance.variantKey).find(
    (entry) => (entry.input === "text" || entry.input === "long_text") && (entry.responsibility === "manager" || entry.responsibility === "ai"),
  );
  expect(field, `${templateKey} has a field a manager may write`).toBeTruthy();
  /*
   * Offer letters refuse Finalize while any field is blank (`requireAllFields`).
   * Fill the rest, then write the line this test checks.
   */
  const document = parseFormDocument(loaded.version.document);
  /*
   * A location or bonus location has to be a real store with OFFER_STORE_CHECK_EARLY_ENABLED on. "Filled in." is
   * refused before the letter can be sent, so those lines use a store (CHANGED ON PURPOSE, #1279: was "Filled in.",
   * which the PDF would refuse anyway; a store passes with the flag off and on).
   */
  const storeLine = field!.key === "location" || field!.key === "bonus_location";
  const finalizedValue = storeLine ? "NE Kearney" : "As finalized.";
  const correctedValue = storeLine ? "NE Grand Island" : "As corrected.";
  const values: Record<string, string> = { [field!.key]: finalizedValue };
  const checked: Record<string, string[]> = {};
  if (document.style?.requireAllFields === true) {
    for (const block of blocksForVariant(document, loaded.instance.variantKey)) {
      if (block.kind === "field" || block.kind === "field_row") {
        for (const entry of block.kind === "field" ? [block.field] : block.fields) {
          if (["manual", "employee", "signature"].includes(entry.responsibility)) continue;
          if (entry.key === field!.key) continue;
          values[entry.key] =
            entry.key === "location" || entry.key === "bonus_location"
              ? "NE Kearney"
              : entry.input === "date"
                ? "2026-10-20"
                : "Filled in.";
        }
      } else if (block.kind === "checkbox_group" && !["manual", "employee", "signature"].includes(block.responsibility)) {
        checked[block.key] = [block.options[0]!.key];
      }
    }
  }
  await send("PATCH", `/api/forms/instances/${original}`, { values, checked });
  await send("POST", `/api/forms/instances/${original}`, { action: "finalize", acknowledgeUnverifiedPolicy: true });

  const reason = `Correcting the ${field!.label} line.`;
  const revision = ((await send("POST", `/api/forms/instances/${original}`, { action: "revise", reason })) as { instance: { id: string } })
    .instance.id;
  expect(revision).not.toBe(original);
  const created_ = store.form_instance_events.find((event) => event.instance_id === revision && event.kind === "created");
  expect(created_?.detail).toMatchObject({ revisionOf: original, reason, revisionNumber: 1 });

  await send("PATCH", `/api/forms/instances/${revision}`, { values: { [field!.key]: correctedValue }, checked: {} });
  await send("POST", `/api/forms/instances/${revision}`, { action: "finalize", acknowledgeUnverifiedPolicy: true });

  const valueOf = (id: string) =>
    store.form_instance_values.find((row) => row.instance_id === id && row.field_key === field!.key)?.value;
  expect(valueOf(original)).toBe(finalizedValue);
  expect(valueOf(revision)).toBe(correctedValue);
  expect(store.form_instances.find((row) => row.id === original)?.status).toBe("revised");
  expect(store.form_instances.find((row) => row.id === revision)?.status).toBe("finalized");
}
