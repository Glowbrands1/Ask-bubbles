# AI Training: submission bell and lesson page layout — now ported (29 Nov 2026)

**Was:** the sibling app's entries `2026-11-20-ai-training-submission-bell.md`
and `2026-11-20-lesson-page-layout.md` said both features stayed in the
sibling "for now" (Pau, 20 Nov 2026). The owner now wants both here.

**Ported:**

- **Lesson page layout** (sibling 30cac4c48, #1177): `lesson-layout.ts`
  sorts the stored lesson markdown into Objective / Learn / Practice /
  Submit; `catalog.ts` `lessonNav` gives "Lesson 4 of 16" and Previous / Next;
  `lesson-screen.tsx` draws the blocks and the sticky section bar. Colours are
  this app's own: Objective on the Magnolia tint, Learn on the Beast tint,
  Submit on the band's Tokyo Green with Charcoal text and the ink button.
- **Card after the steps lined up with the step cards** (sibling 301713546,
  #1408).
- **Submission bell** (sibling 30cac4c48, #1177): `src/lib/ai-training/notify.ts`
  and the `notifyReviewers` call in `submitLessonResponse`; the people are
  this app's own `AI_TRAINING_NOTIFY_EMAILS`; the link opens Manage AI
  Training -> Submissions (`?tab=submissions`). The bell itself, its table
  (`app_notifications`, migration 20261123001000) and its top-bar mount were
  already here, so no new migration.

**Not ported:** nothing left; the sibling's two entries are superseded by
this one.
