# 10 Dec 2026 — IDS: every attendee can add an issue as themselves (ported from the Leadership Hub)

Madeline, 3 Dec 2026: "from the leadership hub, i cannot add IDS topics to the STC DM L10. Can you please ensure all
meeting attendee's can add to IDS?" The Hub fixed it the same day (`c00602c`, its #155): the IDS owner pickers offered
only the meeting's people list, so the leader, or anyone else in the meeting, could not pick themselves.

- **Ask Bubbles: ported here.** The New Issue window and the IDS page's quick add now offer the meeting's people plus
  its leader (`roster.leader`) and the signed-in person, and start on the signed-in person
  (`issueOwners` in `src/features/l10/meeting/MeetingView.tsx`). Tests in `meeting-view.dom.test.tsx`.
- **Ask Sunny: not needed.** Its owner menu already adds every DM-or-higher from Woven to the meeting's people
  (`ownerMenu`, `src/features/l10/lib/ownerMenu.ts`).
- **Chat replay case: not needed.** The change is in the meeting page's pickers; the chat route never reaches them.
