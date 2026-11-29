import type { RosterEmployee } from "@/lib/forms/employee-match";
import type { AccessScope } from "@/types";

/**
 * ============================================================================
 * A STAFF LIST THAT COULD NOT BE READ IS NEVER "NOBODY AT THIS STORE"
 * ============================================================================
 *
 * E1 (owner's review, 28 Nov 2026) fixed the agent loop's roster read: an outage said the staff list could not be
 * checked, never "not on the staff list". Two chat paths read the roster outside the loop, through `loadScopedRoster`,
 * which never throws and gives an empty roster on an outage:
 *
 *   "a coaching form for my whole staff"                 the staff picker (`staff-picker.ts`)
 *   "create this coaching form for everyone on my team"  one draft each (`coaching-for-everyone.ts`)
 *
 * so a directory outage read to the manager as "I couldn't find anyone on the directory for <store>" (audit of 29 Nov
 * 2026, item 5). They read the roster here instead: the read's own outcome, as the loop's `rosterFor` does. "unavailable",
 * a throw, or no answer within the budget is a failed read; a roster that loads (even empty) is read. A scope with no
 * roster to read (`not_checked`) is read as empty, as before.
 *
 * Its own module, not `employee-roster.ts`: tests and the replay pack stand in for that module's readers, and a call
 * from inside it would not reach their stand-ins. The reader is imported when it is called, so the wording below can be
 * read where the server-only roster module cannot be loaded.
 */

/** The same budget as the agent loop's roster read (`ROSTER_READ_BUDGET_MS` in `agent-loop/tools.ts`). */
export const STAFF_LIST_READ_BUDGET_MS = 8_000;

export type StaffListRead = { readonly kind: "read"; readonly roster: RosterEmployee[] } | { readonly kind: "failed" };

export async function readStaffList(scope: AccessScope | null, budgetMs = STAFF_LIST_READ_BUDGET_MS): Promise<StaffListRead> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const { loadScopedRosterResult, withinRosterLimit } = await import("@/lib/forms/employee-roster");
    const result = await Promise.race([
      loadScopedRosterResult(scope),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), budgetMs);
      }),
    ]);
    if (!result || result.status === "unavailable") return { kind: "failed" };
    return { kind: "read", roster: withinRosterLimit(result.status === "ok" ? result.roster : []) };
  } catch {
    return { kind: "failed" };
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/** What the manager is told when the staff list could not be read (E1's words: checked, right now, try again). */
export function staffListUnavailable(place: string): string {
  return `The staff list couldn't be checked right now, so I can't tell who is at **${place}**. Please try again in a moment.`;
}
