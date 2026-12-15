-- BCS NIGHTLY RUN STATUS (Pau, 15 Dec 2026)
--
-- The BCS reporting server builds the seven Bowen stores' reports every night at 8:30 PM Manila time and POSTs its
-- status to the report intake route (`/api/reports/store-performance/intake`, the REPORTING_INGEST_SECRET Bearer
-- check): once when the run starts, again as each step starts or finishes (status RUNNING), and once at the end (PASS
-- or FAIL). Every POST of one run carries the same `run` id, so a run is one row, updated in place.
--
-- Reports > Store Performance shows it to administrators in the "Data status" panel; the chat's
-- read_store_performance returns it to them too.
--
--   run_id       the server's run id, the Manila date and time the run started ("2026-12-15_1716"). Upsert key.
--   started_at   when the run started: the payload's started_at, else the time in the run id (Manila).
--   status       RUNNING, PASS or FAIL.
--   steps        one entry per step (domo, woven, revel_intake, build, finished, bubbles_parser, send):
--                {name, result OK|FAIL|WARN|DISABLED|RUNNING|WAITING, detail, started_at, finished_at, log_tail}.
--                log_tail is capped at 8 KB and masked for secrets before it is saved.
--   raw          the payload as received, with every log tail removed (they are in steps, masked).
--
-- Server-only: the intake writes with the secret key, the page and the chat read through server code that checks
-- Manage integrations. No policy grants the browser's roles anything. Older runs are kept (no automatic delete).
--
-- Not applied by the pull request: applied after merge.

create table if not exists public.bcs_nightly_status (
  run_id text primary key check (run_id ~ '^[A-Za-z0-9_:.-]{1,64}$'),
  status text not null check (status in ('RUNNING', 'PASS', 'FAIL')),
  reason text check (length(reason) <= 2000),
  asof_date date,
  current_step text check (length(current_step) <= 64),
  started_at timestamptz not null,
  finished_at timestamptz,
  steps jsonb not null default '[]'::jsonb check (jsonb_typeof(steps) = 'array'),
  warnings text check (length(warnings) <= 2000),
  raw jsonb not null,
  received_at timestamptz not null default now()
);

create index if not exists bcs_nightly_status_latest_idx
  on public.bcs_nightly_status (started_at desc);

comment on table public.bcs_nightly_status is
  'The BCS reporting server''s nightly runs: one row per run (run_id), updated by every status POST of that run. Shown to administrators on Reports > Store Performance (Data status).';

alter table public.bcs_nightly_status enable row level security;
alter table public.bcs_nightly_status force row level security;
revoke all on public.bcs_nightly_status from anon, authenticated;
