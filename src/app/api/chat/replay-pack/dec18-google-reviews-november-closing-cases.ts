import { expect, vi } from "vitest";

import { APPROVED_GOOGLE_STORES } from "@/config/company/google-reviews";

import { STAFF, WEST_DODGE, type GoogleReviewsMonthsOnFile, type ReplayCase, type ReplayContext } from "./cases";
import { LOOP_STAFF } from "./loop-roster";
import { lastResult, loopStandIn, type LoopView } from "./loop-stand-in";

/**
 * ============================================================================
 * "A 1–2 DAY BUFFER / MONTH-END CLOSE SYNC" (port from the sibling app; managers, 11 and 18 Dec 2026)
 * ============================================================================
 *
 * A month closed at 00:00 Central on the 1st, so on 1–2 Dec the app showed November as final while Google could still
 * remove reviews counted in it. With GOOGLE_REVIEWS_CLOSE_BUFFER_ENABLED on, for the first 2 days of December November
 * is "Closing — final on Dec 3" (`lib/google-reviews/close-buffer.ts`): the chat block and the loop's read_reviews say
 * so, and tell the model the figure can still change. Off (production today), the reply data is as before. Fixture:
 * invented counts on the real store codes; the manager's question is asked on 2 Dec.
 */

const FLAG = "GOOGLE_REVIEWS_CLOSE_BUFFER_ENABLED";
const QUESTION = "is november final for google reviews yet?";
const REPORT = 'Managers, in the sibling app, 11 and 18 Dec 2026: "a 1–2 day buffer / month-end close sync" for Google Reviews';

function onFile(): GoogleReviewsMonthsOnFile {
  return {
    today: "2026-12-02",
    months: Object.fromEntries(APPROVED_GOOGLE_STORES.map((store) => [store.code, { "2026-10": 10, "2026-11": 7, "2026-12": 1 }])),
    removed: [],
  };
}

function start(t: ReplayContext, staff: Parameters<ReplayContext["directory"]>[0]) {
  // Noon Central, 2 Dec: inside the 2-day buffer.
  vi.setSystemTime(new Date("2026-12-02T18:00:00Z"));
  t.directory(staff);
  t.as("location_manager", WEST_DODGE);
  t.googleReviewsMonthsOnFile!(onFile());
  return t.thread();
}

const flagOn = () => process.env[FLAG] === "true";

export const DEC18_GOOGLE_REVIEWS_NOVEMBER_CLOSING_CASES: ReplayCase[] = [
  {
    id: "dec18-google-reviews-november-closing",
    title: `"${QUESTION}" on 2 Dec: November's figures reach the model; with the flag on, that November is closing, final on Dec 3`,
    report: REPORT,
    status: "fixed",
    fixFlags: [FLAG],
    async run(t) {
      await start(t, STAFF).say(QUESTION);
      const data = t.lastReportData?.() ?? "";
      expect(data, "November was not given").toContain("GOOGLE REVIEWS — L3, L6, YTD AND MONTH BY MONTH");
      expect(data).toMatch(/\(store 264, this manager's store\):[^\n]*\bNov 7\b/);
      if (!flagOn()) {
        // Production today: nothing says November is closing.
        expect(data).not.toContain("CLOSING");
        expect(data).not.toContain("Closing — final on");
        return;
      }
      expect(data, "the closing status did not reach the model").toContain("Nov is CLOSING, not final (Closing — final on Dec 3).");
      expect(data).toContain("It becomes final on Dec 3 (00:00 Central)");
      expect(data).toMatch(/\(store 264, this manager's store\):[^\n]*\bNov 7 \(closing, not final\)/);
      expect(data).toContain("A month written here as CLOSING is not final");
    },
  },
  {
    id: "dec18-google-reviews-november-closing-agent-loop",
    title: `the tool loop: "${QUESTION}" on 2 Dec: read_reviews gives November; with the flag on, closing too`,
    report: REPORT,
    status: "fixed",
    fixFlags: [FLAG],
    async run(t) {
      const thread = start(t, [...LOOP_STAFF]);
      const model = loopStandIn((view: LoopView) =>
        lastResult(view, "read_reviews") ? { text: "Here is what the Google Reviews page shows." } : { tool: "read_reviews", input: { store: "Omaha Dodge", period: "November" } },
      );
      t.loopModel!(model);
      await thread.say(QUESTION);
      const output = (model.views.flatMap((view) => view.results.filter((result) => result.tool === "read_reviews")).at(-1)?.output ?? {}) as {
        figures?: { untrusted_text?: string };
        closing?: { month?: string; status?: string; label?: string; final_on?: string; note?: string };
      };
      expect(output.figures?.untrusted_text ?? "", "read_reviews gave no month-by-month figures").toContain("GOOGLE REVIEWS — L3, L6, YTD AND MONTH BY MONTH");
      expect(output.figures?.untrusted_text ?? "").toMatch(/\(store 264, this manager's store\):[^\n]*\bNov 7\b/);
      if (!flagOn()) {
        expect(output).not.toHaveProperty("closing");
        expect(output.figures?.untrusted_text ?? "").not.toContain("CLOSING");
        return;
      }
      expect(output.closing, "closing did not reach the model").toMatchObject({
        month: "2026-11",
        status: "closing",
        label: "Closing — final on Dec 3",
        final_on: "2026-12-03",
      });
      expect(output.closing!.note).toContain("can still change");
      expect(output.figures?.untrusted_text).toContain("Nov is CLOSING, not final (Closing — final on Dec 3).");
    },
  },
];
