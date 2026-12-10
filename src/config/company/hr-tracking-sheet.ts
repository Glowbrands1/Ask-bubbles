import type { HrTrackingCompany } from "@/lib/forms/hr-tracking-sheet";

/**
 * Which rows of HR's tracking spreadsheet are this company's (`src/lib/forms/hr-tracking-sheet.ts`). The shared tabs
 * (CAs, offers, transfers) have a Brand column: this company's rows say "bcs". Its terminations have tabs of their own,
 * named for the brand (the terminations tab, and a store-closure list). The sibling app has its own version of this file.
 */
export const HR_TRACKING_COMPANY: HrTrackingCompany = {
  brand: "bcs",
  ownTabs: /^BCS\b.*\bterms?\b/i,
};
