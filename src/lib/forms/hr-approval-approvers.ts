import "server-only";

import { getSupabaseAdmin } from "@/lib/supabase/server";

import { hrApprovalEnabled } from "./hr-approval-rules";

/**
 * WHO APPROVES FORMS AS HR: the accounts with an unrevoked row in
 * `form_hr_approvers` (migration 20261123002000), keyed to the account id like
 * `forms_all_store_access`. Being on it is what makes an account "HR" inside
 * the app; their role is untouched.
 *
 * Read only while FORMS_HR_APPROVAL_ENABLED is on. Every failure answers "not
 * an approver" — which hides waiting forms from that reader rather than showing
 * them to anybody.
 */
export async function resolveHrApprover(subject: string | null | undefined): Promise<boolean> {
  if (!hrApprovalEnabled() || !subject) return false;
  try {
    const { data, error } = await getSupabaseAdmin()
      .from("form_hr_approvers")
      .select("app_user_id")
      .eq("app_user_id", subject)
      .is("revoked_at", null)
      .maybeSingle();
    return !error && data !== null;
  } catch {
    return false;
  }
}

export interface HrApproverAccount {
  id: string;
  email: string;
}

/**
 * THE APPROVER LIST, AND WHETHER IT COULD BE READ (audit, 29 Nov 2026). A failed read is never "no approver": with
 * nobody on the list a form skips HR (`finalizeGoesToHr`) and a held form goes back to a draft (`hrHoldLive`), so one
 * Supabase blip finalized a Corrective Action past HR. `failed` is a read that errored or threw, logged as
 * `hr_approval.approvers_read_failed`; `ok` with no approvers is the list really being empty. Flag off: `ok`, empty.
 */
export type HrApproversRead =
  | { readonly status: "ok"; readonly approvers: HrApproverAccount[] }
  | { readonly status: "failed" };

export async function readHrApprovers(): Promise<HrApproversRead> {
  if (!hrApprovalEnabled()) return { status: "ok", approvers: [] };
  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.from("form_hr_approvers").select("app_user_id").is("revoked_at", null).limit(50);
    if (error) return approversReadFailed("form_hr_approvers", error);
    if (!data || data.length === 0) return { status: "ok", approvers: [] };
    const ids = (data as { app_user_id: unknown }[])
      .map((row) => row.app_user_id)
      .filter((id): id is string => typeof id === "string");
    const users = await supabase.from("app_users").select("id, email, status").in("id", ids);
    if (users.error || !users.data) return approversReadFailed("app_users", users.error);
    return {
      status: "ok",
      approvers: (users.data as { id: unknown; email: unknown; status: unknown }[])
        .filter((row) => row.status === "active" && typeof row.email === "string" && typeof row.id === "string")
        .map((row) => ({ id: row.id as string, email: (row.email as string).trim().toLowerCase() })),
    };
  } catch (error) {
    return approversReadFailed("threw", error);
  }
}

function approversReadFailed(step: string, error: unknown): HrApproversRead {
  const reason = error instanceof Error ? error.message : typeof (error as { message?: unknown } | null)?.message === "string" ? (error as { message: string }).message : "no data";
  console.error(JSON.stringify({ event: "hr_approval.approvers_read_failed", level: "error", step, reason }));
  return { status: "failed" };
}

/**
 * Every active approver with the email the bell addresses them by, FOR ADDRESSING A BELL OR NAMING HR IN A HISTORY ONLY:
 * empty when the read failed (logged by `readHrApprovers`). Never decide a hold or a Finalize from it: those read
 * `readHrApprovers` and fail closed.
 */
export async function listHrApprovers(): Promise<HrApproverAccount[]> {
  const read = await readHrApprovers();
  return read.status === "ok" ? read.approvers : [];
}

/** The email the bell addresses an account by, or null (also when the read failed: see `readAccountEmail`). */
export async function accountEmail(appUserId: string): Promise<string | null> {
  const read = await readAccountEmail(appUserId);
  return read.status === "ok" ? read.email : null;
}

/**
 * THE EMAIL, AND WHETHER IT COULD BE READ (silent-failure audit, 29 Nov 2026). A failed read used to be "no email", so the
 * follow-up run skipped the form as having nobody to tell. `failed` is logged (`account_email.read_failed`); `ok` with
 * null is an account with no email on file.
 */
export async function readAccountEmail(appUserId: string): Promise<{ readonly status: "ok"; readonly email: string | null } | { readonly status: "failed" }> {
  try {
    const { data, error } = await getSupabaseAdmin().from("app_users").select("email").eq("id", appUserId).maybeSingle();
    if (error) {
      console.error(JSON.stringify({ event: "account_email.read_failed", level: "error", reason: error.message }));
      return { status: "failed" };
    }
    if (!data || typeof (data as { email?: unknown }).email !== "string") return { status: "ok", email: null };
    return { status: "ok", email: ((data as { email: string }).email).trim().toLowerCase() };
  } catch (error) {
    console.error(JSON.stringify({ event: "account_email.read_failed", level: "error", reason: error instanceof Error ? error.message : String(error) }));
    return { status: "failed" };
  }
}

/**
 * WHETHER THE HOLD IS LIVE: the flag on and at least one active approver. Only then is a pending form kept from its
 * creator. Off, or with nobody left to approve (the flag turned off, the last approver revoked), a pending form would
 * otherwise be frozen with no way out, so its creator's edit or Finalize releases it (`releaseStaleHold`).
 */
/*
 * A FAILED READ KEEPS THE HOLD (audit, 29 Nov 2026): the approver list could not be read, so nobody can say the last
 * approver is gone. The form stays with HR and is never released to a draft on a read error.
 */
export async function hrHoldLive(): Promise<boolean> {
  if (!hrApprovalEnabled()) return false;
  const read = await readHrApprovers();
  return read.status === "failed" || read.approvers.length > 0;
}

/** A pending form whose hold is no longer live goes back to an ordinary draft. Only a `pending` row is touched. */
export async function releaseStaleHold(instanceId: string): Promise<void> {
  const { error } = await getSupabaseAdmin()
    .from("form_instances")
    .update({ hr_approval_state: null, hr_approval_requested_at: null })
    .eq("id", instanceId)
    .eq("hr_approval_state", "pending");
  if (error) throw new Error(`Could not release the form from HR approval: ${error.message}`);
}
