# Store Performance for the L10 meeting assistant and the Leadership Hub (16 Dec 2026)

The owner: "bubble ai meeting etc all bubble ai and leadership hub ai to be able to read bubble reporting all of it".

- The DM / GM L10 assistant (`features/l10/assistant/app-tools.server.ts`) gets `read_store_performance`, the chat's own
  `readStorePerformance`, run as the signed-in person (same permission, stores and view as the chat and the page).
- New `POST /api/partner/hub-reports`: the Leadership Hub's server reads Store Performance (every store, plus the BCS
  nightly run's data status), signed exactly like `/api/partner/hub-reviews` (HUB_REVIEWS_SECRET). The body must name
  `report: "store-performance"`, so a signed reviews body cannot be replayed here. The Hub only asks for its admins
  (the owner: "admin only for financials").

**Sibling app: not needed.** Ask Sunny's L10 assistant already has its reports, and the Hub reads Sun Tan City's
reports from its own Reporting tab. Store Performance is Buff City Soap's own report (Bubbles-only data).
