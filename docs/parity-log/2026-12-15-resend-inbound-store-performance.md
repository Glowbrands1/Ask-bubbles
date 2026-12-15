# Resend inbound email → Store Performance import (ported from Ask Sunny, 15 Dec 2026)

**Source.** Ask Sunny `main`, `src/app/api/reporting/inbound-email/route.ts`
and `src/lib/reporting/inbound/` (`webhook-signature.ts`, `resend-client.ts`,
`delivery-gate.ts`).

**Ported, as the same mechanism.**
- `webhook-signature.ts`: copied unchanged (Svix / Standard Webhooks, raw
  body, five-minute timestamp window, constant-time compare), with its tests.
- The route's order of checks: signature → event type → approved sender →
  attachments; 401 only for a bad signature, 503 for a configuration gap, 500
  for a transient failure (Resend retries), 200 `ignored` for everything
  permanent. Same variable names: `RESEND_WEBHOOK_SECRET`, `RESEND_API_KEY`,
  `REPORTING_APPROVED_SENDERS`.
- The Resend receiving API client: the API key goes to `api.resend.com` only,
  never to the signed download URL; inline parts, images and PDFs are never
  downloaded.

**Bubbles' own, on purpose.**
- What happens to a file: each `.xlsx` / `.csv` attachment goes through
  `parseImportFile` and `saveImport`, the Store Performance upload's own code.
  Sunny's report families, parsers and ingestion tables are not ported.
- No subject filter (Sunny's `comp report` fragment): the import recognises
  every file by its tabs and headers, never by subject or file name.
- `.csv` is a candidate here (Woven exports); Sunny takes `.xlsx` (and Sales
  Totals' HTML `.xls`) only.

**Sibling app.** Nothing to port back: this is Sunny's route.
