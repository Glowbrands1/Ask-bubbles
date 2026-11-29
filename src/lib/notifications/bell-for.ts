import "server-only";

import { listNotifications } from "./repository";
import type { BellData } from "./types";

/**
 * THE BELL — the signed-in person's own notifications (`app_notifications`), as the layout hands them to the rail.
 * Port from the sibling app.
 *
 * EVERYONE SIGNED IN HAS IT (owner, 24 Nov 2026: "i need a bell for all users/managers for when HR send back their
 * forms", then "and also when HR approved it, need notification", "should be all for users"). It used to show only to
 * someone who already had a notification, or was an HR approver, "rather than one that is always empty". But the people
 * HR writes to are managers who have never had one, and a manager who pressed Clear all has none again, so the "You
 * sent a form for HR approval" / "HR added a note" / "HR sent your form back" / "HR approved your form" items landed in
 * a bell nobody could open. An empty bell says "Nothing yet".
 *
 * `waitingHr` is the HR approver's count of forms still waiting (null for everyone else), kept on the bar's badge.
 * Still scoped to the caller's own email; no email (a preview with no account) means no bell.
 *
 * A FAILED READ IS SAID, NOT HIDDEN (silent-failure audit, 29 Nov 2026). It used to remove the bell from every page,
 * with no log. Now the bell stays, empty, marked `unavailable` (the panel says the notifications couldn't be loaded
 * just now), and the failure is logged as `notifications.bell_read_failed`. The HR count failing on its own leaves the
 * notifications as read and only drops the count (logged as `notifications.waiting_hr_read_failed`). Never takes down
 * the page.
 */
export async function bellFor(
  identity: { email?: string | null } | null,
  waitingHr: () => Promise<number | null> = async () => null,
  waitingSiblingHr: () => Promise<{ app: string; count: number } | null> = async () => null,
): Promise<BellData | null> {
  const email = identity?.email?.trim().toLowerCase();
  if (!email) return null;
  try {
    const [data, waiting, sibling] = await Promise.all([
      listNotifications(email),
      waitingHr().catch((error: unknown) => {
        bellReadFailed("notifications.waiting_hr_read_failed", error);
        return null;
      }),
      waitingSiblingHr().catch(() => null),
    ]);
    return {
      ...data,
      ...(waiting ? { waitingHr: waiting } : {}),
      ...(sibling && sibling.count > 0 ? { waitingSiblingHr: sibling } : {}),
    };
  } catch (error) {
    bellReadFailed("notifications.bell_read_failed", error);
    return { items: [], unread: 0, unavailable: true };
  }
}

function bellReadFailed(event: string, error: unknown): void {
  console.error(JSON.stringify({ event, level: "error", reason: error instanceof Error ? error.message : String(error) }));
}
