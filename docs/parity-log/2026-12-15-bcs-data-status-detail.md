## 15 Dec 2026: Data status detail and two parsing fixes — Bubbles-only

The first live BCS run showed Domo's note as "WARN(all" (a space inside the
brackets split the step) and a warning code as "[masked]" (a long code of
short words was taken for a key). Fixed in `src/lib/reporting/bcs-status/`,
and each step now says what it does and what its result means (Pau: "cant we
have a detailed view so they know whats happening"). The BCS status code exists
only in this app (see 2026-12-15-bcs-nightly-data-status.md); nothing to port.
