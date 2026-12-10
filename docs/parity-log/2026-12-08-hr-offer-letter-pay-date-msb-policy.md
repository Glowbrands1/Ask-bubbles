# 8 Dec 2026 — HR's offer letter and MSB CA test

HR tested both apps' offer letters and Ask Sunny's MSB corrective action.

- **Offer letter pay** ("if you tell Bubbles 16 it doesnt add the $ or per hour"): fixed here
  (`offerPayLine`; an unclear amount is asked, not guessed). Ask Sunny had the same gap and gets
  the same mechanism for its own letters (both hourly).
- **Offer letter date** ("when you enter the effective date (for compensation) it uses that date as
  the date of the letter"): fixed here (`offerLetterDateFromWords`). Ask Sunny read the card date the
  same way and gets the same fix.
- **A policy the manager names goes on the card**: Ask Sunny refused "policy violated is standards
  of conduct". The rules-book line is ported here (the mechanism). The MSB content itself (Must See
  Behaviors is the Standards of Conduct) stays Sunny-only: this app has no MSB topic
  (`saidOnlyOther: null`).
