/**
 * When the Google review figures update, in the words the Google Reviews page shows (its red note) and the chat is
 * given (port from the sibling app, 18 Dec 2026: "when does it sync" / "can we put a red note on top for that").
 *
 * This app's schedule, not the sibling's: the signed-in Business Profile sync runs from `/api/google-reviews/cron`,
 * hourly at minute 23 (`vercel.json`, "23 * * * *"). Keep the two in step.
 *
 * Client-safe: plain text, no secret.
 */
/* Sibling app, 18 Dec 2026, on "Updates every hour at :45": "what does this mean". The clock times say it plainly. */
export const REVIEWS_SYNC_SCHEDULE = "Checks Google for new reviews every hour (1:23, 2:23, 3:23…). A new review shows up here within about an hour.";

/** The cron's minute past the hour, as `vercel.json` schedules `/api/google-reviews/cron`. */
export const REVIEWS_SYNC_MINUTE = 23;
