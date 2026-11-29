# CHAT_PARALLEL_LOADS (sibling app, 9–10 Nov 2026): ported to Ask Bubbles, default off

**Change in the sibling app.** QA's latency item (a): the chat turn's independent loads start together instead of
one after another (#762, `bc48f1b2`; on in its production since #772). The read-only loads are the few-shot examples,
the cited-manual grounding, the Google-reviews block and the chat data block, which still waits for the reviews result
it reads. The two loads that write are the recalled memory and the long-context summary. Each load is still awaited
where it was, with the same inputs. A rejection is held until that await (`held`).

**Why it was deferred here.** QA, 9 Nov 2026, in the sibling app's entry
`docs/parity-log/2026-11-09-chat-parallel-loads-bubbles-deferred.md`: wait for this app's stage timings
(CHAT_STAGE_TIMINGS, on here). This app's answer path is also ordered differently, with an entity lookup, a handbook
read and a full-manual plan in that stretch, so the early returns needed their own check. The owner asked for the port
on 29 Nov 2026.

**Ported here (`src/lib/ai/server-ask.ts`, `src/lib/ai/held-promise.ts`).** Same flag name, default off, listed off in
`src/config/production-flags.json`.
- **Where the reads start.** This app's turn can stop after the query rewrite in three places: the direct entity
  lookup returns, a failed search throws, and a pinned rule document that cannot be read refuses. So the reads start
  after the last of these (the refusal), not before the rewrite. Every read started is awaited on that turn. They
  overlap the full-manual plan, the briefing, the summaries and the system prompt.
- **The unpushed first attempt was not used.** `claude/chat-parallel-loads-deferred-wip` (9 Nov) started the reads
  before the rewrite, ahead of those three stops.
- **Where the writes start.** The two loads that write start after the conversation's memory and forms-on-file reads
  are awaited, just before the system prompt. Nothing between their start and their awaits can throw: few-shot and
  recalled memory never reject, and the prompt build is pure.

**Not ported.**
- **The sibling's later early start of the few-shot read** (#784, before its query rewrite). FEWSHOT_EXAMPLES is off
  in this app's production, so it would save nothing.
- **CHAT_PARALLEL_REWRITE.** It has no counterpart here: see `2026-11-25-parallel-heading-pick.md`.

**Tests.**
- `held-promise.test.ts`.
- `parallel-loads-structure.test.ts`, the sibling's, adapted to this app's stops. Nothing returns between a start and
  its await, and each await falls back to the same call.
- `parallel-loads-runtime.test.ts`, which runs the real `answerQuestion`:
  - for five turns (a Google-reviews question, an attendance question, a long conversation, a remember turn and a plain
    question), the model's input and the reply are byte-for-byte equal off and on, and the same loads are called with
    the same inputs;
  - off, one load runs at a time; on, the reviews, few-shot and manual reads start before any of them ends;
  - a failing reviews read fails the turn the same way, and neither load that writes runs;
  - a failing manual read still leaves the reviews block.
- The replay pack, two of its ten parts by id (0 and 5: 633 records), with production's flags and then with
  `FLAG_CLASSIFY_ON=CHAT_PARALLEL_LOADS_ENABLED`. The `REPLAY_RECORD` files are identical apart from `ms`: the same
  replies, the same claimed keys, the same pass and expected fail. These records carry replies, not prompts.

**Expected gain in production: small, until QA turns it on.**
- **Few turns take this path.** Production sends every signed-in manager's turn to the agent loop (AGENT_LOOP_USERS
  "*", ANSWER_MODE_ON_LOOP on). Only a turn the loop skips is answered here: a report-context turn or a pending copy.
- **Few loads run.** With production's flags, the only loads that do anything are the Google-reviews block (on a
  review question) and the cited-manual read (on an attendance or policy-section question). FEWSHOT_EXAMPLES,
  CHAT_DATA_TOOLS, LONG_CONTEXT and CHAT_MEMORY are off.
- **What a turn saves.** Those two reads now overlap each other and the full-manual plan and briefing, instead of
  running after them.
- **The timing data.** Stage timings here so far record the form-proposal step only. The latest summary is
  `unreleased-flags-triage.md`: p50 2.75 s, p95 7.06 s per turn. So the saving per turn cannot yet be measured.
