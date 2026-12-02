import "server-only";

import { revokeAuthAccess } from "@/lib/auth/revocation";
import { getSupabaseAdmin } from "@/lib/supabase/server";

import { applyAccessLifecycle, type ApplyDeps, type ApplyOutcome } from "./apply";
import { readWovenAccessConfig } from "./config";
import { loadAccessPlan } from "./load";
import { notifyAdminsOfDisabled } from "@/lib/admin/disable-notices";
import { notifyOps } from "@/lib/ops/alerts";

import { applyOutcomeAlert } from "./apply-alerts";

/**
 * The apply step with the real services: the plan from the database, the
 * migration's functions over PostgREST (20261128003000) and the hardened
 * revocation (Auth Admin ban + session revocation). Only in
 * `WOVEN_ACCESS_MODE=apply`; returns `{ status: "off" }` otherwise without
 * touching anything. Never throws.
 */
export function realApplyDeps(): ApplyDeps {
  const admin = getSupabaseAdmin();
  return {
    loadPlan: (now) => loadAccessPlan(now),
    rpc: (fn, args) => admin.rpc(fn, args) as unknown as PromiseLike<{ data: unknown; error: { message?: string; code?: string } | null }>,
    revokeAuthAccess: (userId) => revokeAuthAccess(userId),
    notifyDisabled: (people) => notifyAdminsOfDisabled(people),
  };
}

export async function runAccessLifecycle(requestedBy: string, now: Date = new Date(), deps: () => ApplyDeps = realApplyDeps): Promise<ApplyOutcome> {
  const config = readWovenAccessConfig();
  if (config.mode !== "apply") return { status: "off" };
  let outcome: ApplyOutcome;
  try {
    outcome = await applyAccessLifecycle({ requestedBy, config, now }, deps());
  } catch {
    outcome = { status: "failed", code: "apply_failed", accessRunId: null };
  }
  /* Owner, 29 Nov 2026: an aborted, failed or half-failed run tells the owner (log always; OPS_ALERT_EMAILS' bell). */
  const alert = applyOutcomeAlert(outcome);
  if (alert) await notifyOps(alert, now);
  return outcome;
}
