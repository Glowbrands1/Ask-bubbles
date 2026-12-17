import { activePermissionMatrix, hasPermission } from "@/lib/permissions";
import type { Role } from "@/types";

/**
 * ============================================================================
 * WHO SEES THE DATA STATUS TAB (Pau, 17 Dec 2026)
 * ============================================================================
 *
 * Pau, looking at Reports > Store Performance > Data status: "can you make sure only [four named people] can see this
 * view".
 *
 * BCS_DATA_STATUS_EMAILS (comma, semicolon or space separated, trimmed, case-insensitive; set in Vercel, never in this
 * repository, which is public): when it lists anyone, ONLY a verified sign-in whose email is on it sees the Data status
 * tab, reads `/api/reports/store-performance/data-status`, and gets `data_status` from the AI
 * (`read_store_performance`). Other administrators get none of it. Empty or unset: the earlier rule, Manage
 * integrations (administrators).
 */
export const BCS_DATA_STATUS_EMAILS = "BCS_DATA_STATUS_EMAILS";

export function bcsDataStatusEmails(raw: string | undefined = process.env[BCS_DATA_STATUS_EMAILS]): string[] {
  return (raw ?? "")
    .split(/[,;\s]+/)
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry.includes("@"));
}

export function mayViewBcsDataStatus(viewer: { readonly role: Role | null; readonly verified?: boolean; readonly email?: string | null }): boolean {
  if (viewer.verified === false) return false;
  const listed = bcsDataStatusEmails();
  if (listed.length === 0) return viewer.role !== null && hasPermission(activePermissionMatrix(), viewer.role, "manage_integrations");
  const email = (viewer.email ?? "").trim().toLowerCase();
  return email !== "" && listed.includes(email);
}
