import { describe, expect, it } from "vitest";
import { metricsSection } from "./report";
import type { ScorecardRow } from "./types";

// Port from the Leadership Hub. Pau, 7 Dec 2026: "these are set up by location, we wouldnt need the DM name". The
// printed report of the BCS GM L10 now has the people's (district) tables first, then one table per store sorted by
// name, whatever the spacing or case (QA, 7 Dec 2026). Invented names.
const row = (metric: string, owner: string): ScorecardRow => ({ id: metric, metric, owner, goal: "≥ 1", goalValue: 1, higherIsBetter: true, format: "number", weeks: [2] });

describe("report metrics on a store scorecard", () => {
  it("the meeting's people first, then the stores sorted by name", () => {
    const m = metricsSection(
      { weekEndings: ["11/01/2026"], scorecard: [row("S - AOV", "Store South"), row("District AOV", "Avery Quill"), row("N - AOV", "Store North"), row("S - Fullness", "store  south")] },
      13,
      ["Avery Quill"],
    );
    expect(m.owners.map((o) => [o.owner, o.rows.length])).toEqual([["Avery Quill", 1], ["Store North", 1], ["Store South", 2]]);
  });
});
