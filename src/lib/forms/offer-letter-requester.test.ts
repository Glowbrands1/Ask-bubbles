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
const { createInstance, loadInstance, saveInstanceValues, finalizePreflight } = await import("./instances");
const { composeOfferLetter, OfferStoreError } = await import("./offer-letter-library");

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

  it("refuses an unknown bonus location when it is typed, and keeps the other lines (OFFER_STORE_CHECK_EARLY_ENABLED on)", async () => {
    process.env.OFFER_STORE_CHECK_EARLY_ENABLED = "true";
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

    const saved = await saveInstanceValues(
      created.id,
      { values: { bonus_location: "Atlantis", supervisor_title: "District Manager" }, checked: {} },
      USER_A,
    );
    expect(saved.rejected).toEqual([
      expect.objectContaining({ key: "bonus_location", reason: expect.stringMatching(/Enter a valid store/) }),
    ]);
    const afterSave = await loadInstance(created.id);
    expect(afterSave?.values.find((row) => row.fieldKey === "bonus_location")?.value ?? "").toBe("");
    expect(afterSave?.values.find((row) => row.fieldKey === "supervisor_title")?.value).toBe("District Manager");

    const kept = await saveInstanceValues(
      created.id,
      { values: { bonus_location: "Kearney, NE" }, checked: {} },
      USER_A,
    );
    expect(kept.rejected).toEqual([]);
    const again = await loadInstance(created.id);
    expect(again?.values.find((row) => row.fieldKey === "bonus_location")?.value).toBe("Kearney, NE");
  });

  it("refuses to start a letter at a store that is not one, and refuses to send a letter that already has a bad bonus location (OFFER_STORE_CHECK_EARLY_ENABLED on)", async () => {
    process.env.OFFER_STORE_CHECK_EARLY_ENABLED = "true";
    await expect(
      createInstance({
        templateKey: "offer-letter-general-manager",
        variantKey: null,
        employeeName: "Riley Navarro",
        locationId: "loc-nowhere",
        locationName: "Atlantis",
        createdBy: USER_A,
        createdByRole: "regional_manager",
        createdByName: "Casey Marin",
        source: "manual",
      }),
    ).rejects.toBeInstanceOf(OfferStoreError);
    expect(store.form_instances).toHaveLength(0);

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
    await saveInstanceValues(
      created.id,
      {
        values: {
          supervisor_title: "District Manager",
          start_date: "2026-12-15",
          pay_line: "Annual Salary of $ 52,000",
          bonus_location: "Kearney, NE",
          bonus_effective_date: "2027-01-01",
          cell_phone_allowance: "N/A",
          signer_phone: "402-555-0199",
        },
        checked: {},
      },
      USER_A,
    );
    const planted = store.form_instance_values!.find(
      (row) => row.instance_id === created.id && row.field_key === "bonus_location",
    );
    expect(planted?.value).toBe("Kearney, NE");
    planted!.value = "Atlantis";
    const loaded = await loadInstance(created.id);
    expect(() => finalizePreflight(loaded!)).toThrow(OfferStoreError);
    expect(() => finalizePreflight(loaded!)).toThrow(/Enter a valid store/);
  });

  it("OFFER_STORE_CHECK_EARLY_ENABLED off (production today): as before, the letter starts, the bonus location is saved as typed, Finalize does not check it, and the PDF refuses it", async () => {
    delete process.env.OFFER_STORE_CHECK_EARLY_ENABLED;
    const elsewhere = await createInstance({
      templateKey: "offer-letter-general-manager",
      variantKey: null,
      employeeName: "Riley Navarro",
      locationId: "loc-nowhere",
      locationName: "Atlantis",
      createdBy: USER_A,
      createdByRole: "regional_manager",
      createdByName: "Casey Marin",
      source: "manual",
    });
    expect(elsewhere.id).toBeTruthy();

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
    const saved = await saveInstanceValues(
      created.id,
      { values: { bonus_location: "Atlantis", supervisor_title: "District Manager" }, checked: {} },
      USER_A,
    );
    expect(saved.rejected).toEqual([]);
    const loaded = await loadInstance(created.id);
    expect(loaded?.values.find((row) => row.fieldKey === "bonus_location")?.value).toBe("Atlantis");
    expect(() => finalizePreflight(loaded!)).not.toThrow(OfferStoreError);

    const values = Object.fromEntries((loaded?.values ?? []).map((row) => [row.fieldKey, row.value ?? ""]));
    expect(() => composeOfferLetter("general-manager", { ...values, bonus_program: "Store bonus", bonus_effective_date: "2027-01-01" })).toThrow(
      /not a Buff City Soap store with a state/,
    );
  });
});
