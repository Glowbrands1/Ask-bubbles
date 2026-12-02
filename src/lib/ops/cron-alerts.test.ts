import { describe, expect, it } from "vitest";

import {
  cronThrewAlert,
  followUpNoticesAlert,
  googleReviewsRunAlert,
  newHireInvitesAlert,
  wovenEmployeeRunAlerts,
} from "./cron-alerts";

/**
 * Owner, 29 Nov 2026: "make sure we see problem first before manager see it". Each scheduled job's failure or
 * half-failure is an ops alert (codes and counts only); a healthy run, or a job switched off on purpose, is none.
 */
const store = (over: Partial<{ read: boolean; complete: boolean; failure: string | null }> = {}) => ({ read: true, complete: true, failure: null, ...over });

describe("googleReviewsRunAlert", () => {
  it("is quiet for a good, switched-off or busy run", () => {
    for (const status of ["succeeded", "disabled", "busy"]) {
      expect(googleReviewsRunAlert({ status, code: null, storesTotal: 7, stores: [store()] })).toBeNull();
    }
  });

  it("tells the owner to reconnect when Google no longer accepts the connection", () => {
    const alert = googleReviewsRunAlert({ status: "failed", code: "authorization_expired", storesTotal: 7, stores: [] });
    expect(alert?.kind).toBe("google_reviews_auth_expired");
    expect(alert?.detail).toContain("authorization_expired");
  });

  it("counts the stores a partial run did not fully read, with their codes sorted", () => {
    const alert = googleReviewsRunAlert({
      status: "partial",
      code: null,
      storesTotal: 7,
      stores: [store(), store({ failure: "rate_limited" }), store({ read: false, failure: "network_error" }), store({ complete: false })],
    });
    expect(alert?.kind).toBe("google_reviews_sync_partial");
    expect(alert?.detail).toContain("3 of 7 stores (network_error, rate_limited)");
  });

  it("says a run that ran out of time", () => {
    const alert = googleReviewsRunAlert({ status: "partial", code: "time_budget_exceeded", storesTotal: 7, stores: [store({ complete: false })] });
    expect(alert?.detail).toContain("(time_budget_exceeded)");
  });

  it("names the missing settings by variable name", () => {
    const alert = googleReviewsRunAlert({ status: "not_configured", code: "not_configured", missing: ["B_KEY", "A_KEY"], storesTotal: 7, stores: [] });
    expect(alert?.kind).toBe("google_reviews_not_configured");
    expect(alert?.detail).toContain("missing A_KEY, B_KEY");
  });

  it("is the same alert for the same failure, so the hourly run rings once a day", () => {
    const a = googleReviewsRunAlert({ status: "failed", code: "api_disabled", storesTotal: 7, stores: [] });
    const b = googleReviewsRunAlert({ status: "failed", code: "api_disabled", storesTotal: 7, stores: [] });
    expect(a).toEqual(b);
    expect(a?.kind).toBe("google_reviews_sync_failed");
  });
});

describe("wovenEmployeeRunAlerts", () => {
  const off = { status: "off" } as const;

  it("is quiet when the sync and every step went through, or the sync is off or busy", () => {
    expect(wovenEmployeeRunAlerts({ sync: { status: "succeeded" }, accountLinks: off, positionSync: { status: "completed", failed: 0 }, newHireNotices: { status: "completed", failed: 0, webhookFailed: 0 } })).toEqual([]);
    expect(wovenEmployeeRunAlerts({ sync: { status: "disabled" }, accountLinks: off, positionSync: off, newHireNotices: off })).toEqual([]);
    expect(wovenEmployeeRunAlerts({ sync: { status: "busy" }, accountLinks: off, positionSync: off, newHireNotices: off })).toEqual([]);
  });

  it("tells the owner when the directory sync fails, since nothing after it ran", () => {
    const [alert] = wovenEmployeeRunAlerts({ sync: { status: "failed", code: "woven_unreachable" }, accountLinks: off, positionSync: off, newHireNotices: off });
    expect(alert.kind).toBe("woven_directory_sync_failed");
    expect(alert.detail).toContain("failed (woven_unreachable)");
    expect(alert.detail).toContain("terminated sign-ins");
  });

  it("tells the owner of a rejected sync", () => {
    expect(wovenEmployeeRunAlerts({ sync: { status: "rejected", code: "too_many_removed" }, accountLinks: off, positionSync: off, newHireNotices: off })[0].kind).toBe("woven_directory_sync_failed");
  });

  it("lists every step after a good sync that failed, was blocked or lost rows", () => {
    const [alert] = wovenEmployeeRunAlerts({
      sync: { status: "succeeded" },
      accountLinks: { status: "off", code: "actor_not_an_administrator" },
      positionSync: { status: "blocked", code: "too_many_changes" },
      newHireNotices: { status: "completed", failed: 0, webhookFailed: 2 },
    });
    expect(alert.kind).toBe("woven_employee_steps_failed");
    expect(alert.detail).toBe("The directory sync succeeded, but: account_links actor_not_an_administrator; position_sync too_many_changes; new_hire_notices 2_failed.");
  });
});

describe("newHireInvitesAlert", () => {
  it("is quiet when invitations are switched off on purpose or all went out", () => {
    expect(newHireInvitesAlert({ status: "off", code: "new_hire_invites_off" })).toBeNull();
    expect(newHireInvitesAlert({ status: "completed", failed: 0 })).toBeNull();
  });

  it("tells the owner of failed sends, a blocked run or a broken setup", () => {
    expect(newHireInvitesAlert({ status: "completed", failed: 3 })?.detail).toContain("(3_failed)");
    expect(newHireInvitesAlert({ status: "blocked", code: "guards" })?.kind).toBe("new_hire_invites_stalled");
    expect(newHireInvitesAlert({ status: "off", code: "misconfigured" })?.detail).toContain("(misconfigured)");
  });
});

describe("followUpNoticesAlert", () => {
  it("is quiet when every manager due a reminder was rung", () => {
    expect(followUpNoticesAlert({ due: 4, overdue: 1, noRecipient: 0, recipientUnread: 0 })).toBeNull();
  });

  it("counts the forms whose manager could not be read or who has no one to tell", () => {
    const alert = followUpNoticesAlert({ due: 4, overdue: 1, noRecipient: 1, recipientUnread: 2 });
    expect(alert?.kind).toBe("form_follow_up_notices_missed");
    expect(alert?.detail).toContain("2 whose manager could not be read, 1 with no one to tell");
  });
});

describe("cronThrewAlert", () => {
  it("names the job and the error's class only, never its message", () => {
    const alert = cronThrewAlert("google_reviews", new TypeError("row for someone@example.test"));
    expect(alert.detail).toContain("google_reviews");
    expect(alert.detail).toContain("TypeError");
    expect(alert.detail).not.toContain("example.test");
  });
});
