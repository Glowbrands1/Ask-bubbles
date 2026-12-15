import "server-only";

/**
 * WHOSE INBOUND EMAIL MAY BECOME STORE PERFORMANCE DATA.
 *
 * Ported from the sibling app (`src/lib/reporting/inbound/delivery-gate.ts`). The
 * mechanism is the same; the sibling's subject filter is not ported, because every
 * file this app imports is recognised by its own tabs and headers
 * (`parseImportFile`), never by a subject line or a file name.
 *
 * NOT A SECURITY BOUNDARY. A `From` address is trivially forged; the webhook
 * SIGNATURE is what proves the delivery came from Resend, and the route checks
 * it first. This list answers the narrower question of whose files we agreed
 * to import, so a forwarding rule pointed at the wrong mailbox, or a colleague
 * replying to the thread, cannot file figures.
 *
 * A REJECTED SENDER IS ACKNOWLEDGED (200, `ignored`), never refused: a webhook
 * answered non-2xx is retried, and a wrong sender will never become right. The
 * reason returned never names the list.
 */

/** Server-side, comma-separated. Never NEXT_PUBLIC_. Same name as in the sibling app. */
export const APPROVED_SENDERS_ENV = "REPORTING_APPROVED_SENDERS";

/**
 * The bare address from a `From` header. Angle brackets win when present,
 * because a display NAME can contain anything, including a second address put
 * there to be mistaken for the real one.
 */
export function extractEmailAddress(from: string | null | undefined): string | null {
  if (!from) return null;
  const angled = /<([^<>]+)>\s*$/.exec(from.trim());
  const candidate = (angled ? angled[1] : from).trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+$/.test(candidate) ? candidate : null;
}

/** The configured list: case folded, trimmed, empty entries dropped. */
export function approvedSenders(raw: string | undefined = process.env[APPROVED_SENDERS_ENV]): string[] {
  return [
    ...new Set(
      (raw ?? "")
        .split(/[,;\s]+/)
        .map((entry) => entry.trim().toLowerCase())
        .filter((entry) => entry.length > 0 && entry.includes("@")),
    ),
  ];
}

export function approvedSendersConfigured(): boolean {
  return approvedSenders().length > 0;
}

export type SenderGateOutcome =
  | { admit: true; address: string }
  | { admit: false; code: "not_configured" | "sender_not_approved" };

/**
 * EXACT ADDRESS MATCH ONLY: no domain wildcards, no suffix matching (a suffix
 * match on `@glowbrands.com` also matches `x@notglowbrands.com`). An unset list
 * admits NOBODY, rather than defaulting to everybody.
 */
export function admitSender(from: string | null | undefined, allowlist: string[] = approvedSenders()): SenderGateOutcome {
  if (allowlist.length === 0) return { admit: false, code: "not_configured" };
  const address = extractEmailAddress(from);
  if (!address || !allowlist.includes(address)) return { admit: false, code: "sender_not_approved" };
  return { admit: true, address };
}
