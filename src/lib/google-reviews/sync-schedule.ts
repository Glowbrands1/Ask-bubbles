/**
 * When the Google review figures update, in the words the Google Reviews page shows (its red note) and the chat is
 * given (port from the sibling app, 18 Dec 2026: "when does it sync" / "can we put a red note on top for that").
 *
 * This app's schedule, not the sibling's: the signed-in Business Profile sync runs from `/api/google-reviews/cron`,
 * hourly at minute 23 (`vercel.json`, "23 * * * *"). Keep the two in step.
 *
 * Client-safe: plain text, no secret.
 */
export const REVIEWS_SYNC_SCHEDULE = "Updates every hour at :23. New Google reviews show up here within an hour.";

/** The cron's minute past the hour, as `vercel.json` schedules `/api/google-reviews/cron`. */
export const REVIEWS_SYNC_MINUTE = 23;
