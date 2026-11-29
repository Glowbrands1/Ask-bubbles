import { expect, vi } from "vitest";

import { LOOP_FAILED_REPLY } from "@/lib/ai/agent-loop/replies";
import { MODEL_BUSY_MESSAGE } from "@/lib/ai/model-retry";

import { WEST_DODGE, type ReplayCase, type ReplayContext } from "./cases";
import { LOOP_STAFF } from "./loop-roster";
import { loopStandIn } from "./loop-stand-in";

/**
 * ============================================================================
 * AN OVERLOADED MODEL IN THE AGENT LOOP SAYS "BUSY, SEND IT AGAIN" (the owner, 29 Nov 2026)
 * ============================================================================
 *
 * Port from the sibling app. MODEL_RETRY_ENABLED (new here, default off) gives the busy wording on call-claude's path.
 * The agent loop, which every manager uses, turned an overloaded 529 into its generic failure line. With the flag on,
 * the loop now gives the same busy message (`modelBusyError`); off, or for any other failure, its line is unchanged.
 * Fenna Prewitt is the loop roster's invented person (`loop-roster.ts`).
 */
const REPORT = "The owner (29 Nov 2026): the \"busy, try again\" message working in the agent loop too";
const SAID = "verbal CA for fenna prewitt, she was 20 minutes late on 11/18/26";

function start(t: ReplayContext) {
  vi.setSystemTime(new Date("2026-11-20T16:00:00Z"));
  t.directory([...LOOP_STAFF]);
  t.as("location_manager", WEST_DODGE);
  return t.thread();
}

async function failureOf(t: ReplayContext): Promise<string | null> {
  const thread = start(t);
  t.loopModel!(loopStandIn(() => ({ fail: true, overloaded: true })));
  return thread.say(SAID).then(() => null, (error: unknown) => String((error as Error).message));
}

export const NOV29_AGENT_LOOP_MODEL_BUSY_CASES: ReplayCase[] = [
  {
    id: "nov29-agent-loop-overloaded-says-busy",
    title: "An overloaded model in the agent loop: the manager is told Bubbles is busy and to send it again, not the generic failure line",
    report: REPORT,
    status: "fixed",
    fixFlags: ["AGENT_LOOP_ENABLED", "MODEL_RETRY_ENABLED"],
    async run(t) {
      if (!t.loopOn?.() || process.env.MODEL_RETRY_ENABLED !== "true") return;
      const failure = await failureOf(t);
      expect(failure, "an overloaded turn answered 200").not.toBeNull();
      expect(failure).toContain(MODEL_BUSY_MESSAGE);
      expect(failure).toMatch(/\b503\b/);
      expect(failure).not.toContain(LOOP_FAILED_REPLY);
    },
  },
  {
    id: "nov29-agent-loop-overloaded-flag-off-keeps-loop-line",
    title: "MODEL_RETRY_ENABLED off: an overloaded model in the agent loop keeps the loop's own failure line, as before",
    report: REPORT,
    status: "fixed",
    fixFlags: ["AGENT_LOOP_ENABLED"],
    async run(t) {
      if (!t.loopOn?.()) return;
      const saved = process.env.MODEL_RETRY_ENABLED;
      delete process.env.MODEL_RETRY_ENABLED;
      try {
        const failure = await failureOf(t);
        expect(failure, "an overloaded turn answered 200").not.toBeNull();
        expect(failure).toContain(LOOP_FAILED_REPLY);
        expect(failure).toMatch(/\b502\b/);
        expect(failure).not.toContain(MODEL_BUSY_MESSAGE);
      } finally {
        if (saved === undefined) delete process.env.MODEL_RETRY_ENABLED;
        else process.env.MODEL_RETRY_ENABLED = saved;
      }
    },
  },
];
