import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fakeSupabase, type FakeStore } from "@/test/fake-supabase";

/**
 * The offer letter is signed by the person who creates it (Pau). Invented
 * accounts only.
 */

const ORIGINAL = { ...process.env };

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

const { ensureTemplateLibrary } = await import("./repository");
const { createInstance, loadInstance, saveInstanceValues } = await import("./instances");
const { composeOfferLetter } = await import("./offer-letter-library");

const USER_A = "user-a-casey";

describe("an offer letter created by user A", () => {
  beforeEach(async () => {
    for (const key of Object.keys(store)) (store as unknown as Record<string, unknown[]>)[key] = [];
    await ensureTemplateLibrary("system");
  });
  afterEach(() => {
    process.env = { ...ORIGINAL };
  });

  it("renders user A's name and title, and a later edit cannot replace them", async () => {
    const created = await createInstance({
      templateKey: "offer-letter-general-manager",
      variantKey: null,
      employeeName: "Riley Navarro",
      locationId: "loc-66",
      locationName: "Kearney, NE",
      createdBy: USER_A,
      createdByRole: "regional_manager",
      createdByName: "Casey Marin",
      source: "manual",
    });
    const loaded = await loadInstance(created.id);
    const value = (key: string) => loaded?.values.find((row) => row.fieldKey === key)?.value;
    expect(value("signer_name")).toBe("Casey Marin");
    expect(value("signer_title")).toBe("Regional Manager");

    await saveInstanceValues(created.id, { values: { signer_name: "Alex Quinn", signer_title: "Owner" }, checked: {} }, USER_A);
    const again = await loadInstance(created.id);
    const kept = (key: string) => again?.values.find((row) => row.fieldKey === key)?.value;
    expect(kept("signer_name")).toBe("Casey Marin");
    expect(kept("signer_title")).toBe("Regional Manager");

    const values = Object.fromEntries((again?.values ?? []).map((row) => [row.fieldKey, row.value ?? ""]));
    const letter = composeOfferLetter("general-manager", values).join("\n");
    expect(letter).toContain("Casey Marin");
    expect(letter).toContain("Regional Manager");
    expect(letter).toContain("at our NE Kearney location");
    expect(letter).not.toContain("Alex Quinn");
  });
});
