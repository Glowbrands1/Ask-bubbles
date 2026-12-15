/**
 * ============================================================================
 * THE BCS NIGHTLY RUN'S STATUS, AS THE SERVER POSTS IT (Pau, 15 Dec 2026)
 * ============================================================================
 *
 * The BCS reporting server builds the seven Bowen stores' reports every night at 8:30 PM Manila time and POSTs a
 * status JSON to the report intake route: when the run starts, as each step starts or finishes ("RUNNING"), and at
 * the end ("PASS" or "FAIL"). Every POST of one run carries the same `run` id; the row is updated in place.
 *
 *   {
 *     "type": "bcs_status", "status": "PASS", "reason": "", "asof": "2026-12-13", "run": "2026-12-15_1716",
 *     "finished_at": "2026-12-15 17:19:22 PHT",
 *     "steps": "domo:FAIL(2) woven:OK revel_intake:OK(14) build:OK finished:OK bubbles_parser:OK send:enabled=0",
 *     "warnings": "domo_export_rc_2",
 *     "current_step": "build",                       // while RUNNING
 *     "steps_detail": [{ "name": "domo", "result": "FAIL", "detail": "2", "started_at": "…", "finished_at": "…",
 *                        "log_tail": "…last 20–40 log lines…" }]
 *   }
 *
 * Unknown fields are ignored (the server may add some). Every time in the payload is Manila time, whatever its
 * label says (the server's clock prints Manila as "PHT" or "PST"); a time with an explicit UTC offset keeps it.
 *
 * LOGS ARE MASKED HERE, as a safety net on top of the server's own cleaning: anything that looks like a password,
 * token, Bearer header, key or URL credential is replaced, a path naming a `.env` file is hidden, and each step's
 * log tail is capped at 8 KB (its newest lines kept, "(truncated)" in front). Pure: no reads, no clock.
 */

export const BCS_STATUS_TYPE = "bcs_status";

/** The run's steps, in the order the server runs them, with the names the panel shows. */
export const BCS_STEPS = [
  { name: "domo", label: "Domo", does: "Downloads the stores' sales export from Domo." },
  { name: "woven", label: "Woven", does: "Downloads schedules and labor from Woven." },
  { name: "revel_intake", label: "Revel intake", does: "Reads the Revel files the server received." },
  { name: "build", label: "Build", does: "Builds the seven stores' report workbooks." },
  { name: "finished", label: "Finished report", does: "Checks the finished report is complete." },
  { name: "bubbles_parser", label: "Bubbles parser check", does: "Checks Ask Bubbles can read the finished report." },
  { name: "send", label: "Send/upload", does: "Uploads the finished report to Ask Bubbles." },
] as const;

export type RunStatus = "RUNNING" | "PASS" | "FAIL";
/** OK, FAIL, WARN, DISABLED as the server reports them; RUNNING for the step under way; WAITING for one not started. */
export type StepResult = "OK" | "FAIL" | "WARN" | "DISABLED" | "RUNNING" | "WAITING";

export interface BcsStep {
  readonly name: string;
  readonly result: StepResult;
  readonly detail: string | null;
  readonly started_at: string | null;
  readonly finished_at: string | null;
  readonly log_tail: string | null;
}

/** One run as it is stored (`bcs_nightly_status`). Times are ISO instants. */
export interface BcsRunRecord {
  readonly run_id: string;
  readonly status: RunStatus;
  readonly reason: string | null;
  readonly asof_date: string | null;
  readonly current_step: string | null;
  readonly started_at: string;
  readonly finished_at: string | null;
  readonly steps: readonly BcsStep[];
  readonly warnings: string | null;
  readonly raw: Record<string, unknown>;
}

export class BcsStatusError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BcsStatusError";
  }
}

export const LOG_TAIL_MAX_BYTES = 8 * 1024;
const TRUNCATED_NOTE = "(truncated)\n";
const SHORT_TEXT_MAX = 2000;
const DETAIL_MAX = 500;
const RUN_ID = /^[A-Za-z0-9_:.-]{1,64}$/;
const STEP_NAME = /^[a-z0-9_-]{1,64}$/;

/* ------------------------------------------------------------------ masking --- */

const MASK = "[masked]";

/**
 * Masks anything in a line of log or text that looks like a secret. Deliberately eager: a masked word costs a
 * reader nothing, a leaked key costs a rotation.
 */
export function maskSecrets(input: string): string {
  return (
    input
      // A path naming a .env file (/srv/bcs/.env, C:\bcs\.env.local, .env): never shown.
      .replace(/(?:[A-Za-z]:)?[^\s"'`]*\.env(?:\.[A-Za-z0-9_-]+)?\b[^\s"'`]*/g, "[path hidden]")
      // Authorization headers.
      .replace(/\b(Bearer|Basic|Token)\s+[A-Za-z0-9._~+/=-]{6,}/gi, `$1 ${MASK}`)
      // user:password@host in a URL.
      .replace(/(\b[a-z][a-z0-9+.-]*:\/\/)[^\s/@:]+:[^\s/@]+@/gi, `$1${MASK}@`)
      // key=value / key: value pairs whose key names a secret.
      .replace(
        /\b([A-Za-z0-9_.-]*(?:password|passwd|pwd|secret|token|api[_-]?key|apikey|access[_-]?key|private[_-]?key|client[_-]?secret|credential|auth)[A-Za-z0-9_.-]*)(["']?\s*[=:]\s*)("[^"]*"|'[^']*'|[^\s,;&]+)/gi,
        `$1$2${MASK}`,
      )
      // JSON web tokens.
      .replace(/\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]*/g, MASK)
      // Long key-like strings: 32+ characters of letters, digits and key punctuation, with both letters and digits, and
      // a run of 16+ characters with no "_" or "-" in it. A long code made of short words ("woven_plan_2026-12-14_
      // missing") is an identifier, not a key, and stays readable (15 Dec 2026: a warning code was masked).
      .replace(/[A-Za-z0-9_+=-]{32,}/g, (word) =>
        /[A-Za-z]/.test(word) && /\d/.test(word) && word.split(/[_-]/).some((part) => part.length >= 16) ? MASK : word,
      )
  );
}

const byteLength = (text: string) => new TextEncoder().encode(text).length;

/** Masks a step's log tail and caps it at 8 KB, keeping its newest lines; "(truncated)" in front when cut. */
export function cleanLogTail(input: string): string {
  const masked = maskSecrets(input.replace(/\r\n?/g, "\n")).replace(/[^\S\n\t]+$/gm, "");
  if (byteLength(masked) <= LOG_TAIL_MAX_BYTES) return masked;
  const budget = LOG_TAIL_MAX_BYTES - byteLength(TRUNCATED_NOTE);
  // Keep the end (the newest lines), cut on a line boundary when one is near.
  let tail = masked;
  while (byteLength(tail) > budget) tail = tail.slice(Math.max(1, Math.ceil((byteLength(tail) - budget) / 4)));
  const newline = tail.indexOf("\n");
  if (newline >= 0 && newline < 200) tail = tail.slice(newline + 1);
  return TRUNCATED_NOTE + tail;
}

const shortText = (value: unknown, max = SHORT_TEXT_MAX): string | null => {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const text = maskSecrets(String(value)).trim();
  if (!text) return null;
  return text.length > max ? `${text.slice(0, max - 13)} (truncated)` : text;
};

/* -------------------------------------------------------------------- times --- */

/** Manila is UTC+8 all year (no daylight saving). */
const MANILA_OFFSET = "+08:00";

/**
 * A time from the payload as an ISO instant. "2026-12-15 17:19:22 PHT" (or "PST", the server's label for Manila, or
 * no label) is Manila time; "2026-12-15T09:19:22Z" or "…+08:00" keeps its offset. Null when it is not a time.
 */
export function parseManilaTime(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  const match = /^(\d{4}-\d{2}-\d{2})[T ](\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*(Z|[+-]\d{2}:?\d{2})?(?:\s*[A-Za-z]{2,5})?$/.exec(text);
  if (!match) return null;
  const [, date, hour, minute, second = "00", offset] = match;
  const zone = offset ? (offset === "Z" ? "Z" : offset.length === 5 ? `${offset.slice(0, 3)}:${offset.slice(3)}` : offset) : MANILA_OFFSET;
  const instant = new Date(`${date}T${hour.padStart(2, "0")}:${minute}:${second}${zone}`);
  return Number.isNaN(instant.getTime()) ? null : instant.toISOString();
}

/** The run id's own start time: "2026-12-15_1716" is 5:16 PM Manila on 15 Dec 2026. */
export function runIdStartTime(runId: string): string | null {
  const match = /^(\d{4}-\d{2}-\d{2})[_T ](\d{2})(\d{2})(\d{2})?$/.exec(runId);
  return match ? parseManilaTime(`${match[1]} ${match[2]}:${match[3]}:${match[4] ?? "00"}`) : null;
}

/* -------------------------------------------------------------------- steps --- */

function stepResult(value: string): { result: StepResult; detail: string | null } {
  const text = value.trim();
  const coded = /^([A-Za-z]+)(?:\((.*)\))?$/.exec(text);
  if (coded) {
    const code = coded[1].toUpperCase();
    const detail = coded[2]?.trim() || null;
    if (code === "OK" || code === "PASS" || code === "DONE") return { result: "OK", detail };
    if (code === "FAIL" || code === "FAILED" || code === "ERROR") return { result: "FAIL", detail };
    if (code === "WARN" || code === "WARNING") return { result: "WARN", detail };
    if (code === "DISABLED" || code === "SKIP" || code === "SKIPPED" || code === "OFF") return { result: "DISABLED", detail };
    if (code === "RUNNING" || code === "STARTED" || code === "START") return { result: "RUNNING", detail };
    if (code === "WAITING" || code === "PENDING") return { result: "WAITING", detail };
  }
  // "send:enabled=0": the step is switched off on the server.
  if (/^enabled=0$/i.test(text)) return { result: "DISABLED", detail: text };
  if (/^enabled=1$/i.test(text)) return { result: "OK", detail: text };
  // Anything else is shown as a warning with the server's own words, never dropped.
  return { result: "WARN", detail: text || null };
}

/** "domo:FAIL(2) woven:OK send:enabled=0" → one entry per step, in the order written. */
export function parseStepsString(steps: string): BcsStep[] {
  const out: BcsStep[] = [];
  // A result's bracketed detail may hold spaces: "domo:WARN(all zeros)" is one step (15 Dec 2026, the first live run).
  for (const match of steps.trim().matchAll(/([A-Za-z0-9_-]+):([A-Za-z]+\([^)]*\)|\S+)/g)) {
    const name = match[1].toLowerCase();
    if (!STEP_NAME.test(name)) continue;
    const { result, detail } = stepResult(match[2]);
    out.push({ name, result, detail: detail ? shortText(detail, DETAIL_MAX) : null, started_at: null, finished_at: null, log_tail: null });
  }
  return out;
}

/** `steps_detail`: [{name, result, detail, started_at, finished_at, log_tail}]; entries without a usable name are skipped. */
export function parseStepsDetail(value: unknown): BcsStep[] {
  if (!Array.isArray(value)) return [];
  const out: BcsStep[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object") continue;
    const item = entry as Record<string, unknown>;
    const name = typeof item.name === "string" ? item.name.trim().toLowerCase() : "";
    if (!STEP_NAME.test(name)) continue;
    const parsed = typeof item.result === "string" ? stepResult(item.result) : { result: "WARN" as StepResult, detail: null };
    out.push({
      name,
      result: parsed.result,
      detail: shortText(item.detail, DETAIL_MAX) ?? (parsed.detail ? shortText(parsed.detail, DETAIL_MAX) : null),
      started_at: parseManilaTime(item.started_at),
      finished_at: parseManilaTime(item.finished_at),
      log_tail: typeof item.log_tail === "string" && item.log_tail.trim() ? cleanLogTail(item.log_tail) : null,
    });
  }
  return out;
}

const stepOrder = (name: string) => {
  const index = BCS_STEPS.findIndex((step) => step.name === name);
  return index < 0 ? BCS_STEPS.length : index;
};

/** Two lists of the same run's steps, the later one winning field by field (a field it leaves out is kept). */
export function mergeSteps(earlier: readonly BcsStep[], later: readonly BcsStep[]): BcsStep[] {
  const merged = new Map<string, BcsStep>();
  for (const step of earlier) merged.set(step.name, step);
  for (const step of later) {
    const before = merged.get(step.name);
    merged.set(
      step.name,
      before
        ? {
            name: step.name,
            result: step.result,
            detail: step.detail ?? before.detail,
            started_at: step.started_at ?? before.started_at,
            finished_at: step.finished_at ?? before.finished_at,
            log_tail: step.log_tail ?? before.log_tail,
          }
        : step,
    );
  }
  const order = [...merged.keys()];
  return [...merged.values()].sort((a, b) => stepOrder(a.name) - stepOrder(b.name) || order.indexOf(a.name) - order.indexOf(b.name));
}

/* ------------------------------------------------------------------ payload --- */

function runStatus(value: unknown): RunStatus {
  const code = typeof value === "string" ? value.trim().toUpperCase() : "";
  if (code === "PASS" || code === "OK" || code === "SUCCESS") return "PASS";
  if (code === "FAIL" || code === "FAILED" || code === "ERROR") return "FAIL";
  if (code === "RUNNING" || code === "STARTED" || code === "START" || code === "IN_PROGRESS") return "RUNNING";
  throw new BcsStatusError('"status" must be RUNNING, PASS or FAIL.');
}

/** Every string in the raw payload masked, every log tail removed (they are kept, masked and capped, in steps). */
function cleanRaw(value: unknown, depth = 0): unknown {
  if (depth > 6) return null;
  if (typeof value === "string") return value.length > SHORT_TEXT_MAX ? `${maskSecrets(value.slice(0, SHORT_TEXT_MAX))} (truncated)` : maskSecrets(value);
  if (Array.isArray(value)) return value.slice(0, 50).map((entry) => cleanRaw(entry, depth + 1));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>).slice(0, 60)) {
      if (key === "log_tail") continue;
      out[key] = cleanRaw(entry, depth + 1);
    }
    return out;
  }
  return value;
}

/**
 * The payload as a run record, or BcsStatusError (the route's 400) when it is not a status: not an object, another
 * `type`, no usable `run` id, or a status other than RUNNING, PASS or FAIL. `receivedAt` stands in for the start time
 * when neither the payload nor the run id gives one.
 */
export function parseBcsStatus(body: unknown, receivedAt: Date): BcsRunRecord {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new BcsStatusError("The body must be a JSON object.");
  const payload = body as Record<string, unknown>;
  if (payload.type !== undefined && payload.type !== BCS_STATUS_TYPE) throw new BcsStatusError(`"type" must be "${BCS_STATUS_TYPE}".`);
  const runId = typeof payload.run === "string" ? payload.run.trim() : "";
  if (!runId) throw new BcsStatusError('"run" (the run id) is missing.');
  if (!RUN_ID.test(runId)) throw new BcsStatusError('"run" must be up to 64 letters, digits, "_", "-", ":" or ".".');
  const status = runStatus(payload.status);

  const fromString = typeof payload.steps === "string" ? parseStepsString(payload.steps) : [];
  const fromDetail = parseStepsDetail(payload.steps_detail ?? (Array.isArray(payload.steps) ? payload.steps : undefined));
  const asof = typeof payload.asof === "string" && /^\d{4}-\d{2}-\d{2}$/.test(payload.asof.trim()) ? payload.asof.trim() : null;
  const currentStep = typeof payload.current_step === "string" && STEP_NAME.test(payload.current_step.trim().toLowerCase()) ? payload.current_step.trim().toLowerCase() : null;

  return {
    run_id: runId,
    status,
    reason: shortText(payload.reason),
    asof_date: asof,
    current_step: status === "RUNNING" ? currentStep : null,
    started_at: parseManilaTime(payload.started_at) ?? runIdStartTime(runId) ?? receivedAt.toISOString(),
    finished_at: status === "RUNNING" ? null : parseManilaTime(payload.finished_at),
    steps: mergeSteps(fromString, fromDetail),
    warnings: shortText(payload.warnings),
    raw: cleanRaw(payload) as Record<string, unknown>,
  };
}

/**
 * A new POST for a run already stored: the new one wins, but a step's fields it leaves out are kept, and a late
 * RUNNING update (a retry delivered after the end) never turns a finished run back into a running one.
 */
export function mergeRun(existing: BcsRunRecord | null, incoming: BcsRunRecord): BcsRunRecord {
  if (!existing) return incoming;
  const finishedAlready = existing.status !== "RUNNING" && incoming.status === "RUNNING";
  const base = finishedAlready ? { ...incoming, status: existing.status, current_step: null, finished_at: existing.finished_at, reason: existing.reason ?? incoming.reason } : incoming;
  return {
    ...base,
    asof_date: base.asof_date ?? existing.asof_date,
    started_at: existing.started_at < base.started_at ? existing.started_at : base.started_at,
    warnings: base.warnings ?? existing.warnings,
    steps: finishedAlready ? mergeSteps(incoming.steps, existing.steps) : mergeSteps(existing.steps, incoming.steps),
  };
}
