import { describe, expect, it } from "vitest";

import {
  BcsStatusError,
  LOG_TAIL_MAX_BYTES,
  cleanLogTail,
  maskSecrets,
  mergeRun,
  parseBcsStatus,
  parseManilaTime,
  parseStepsString,
  runIdStartTime,
} from "./parse";
import { buildDataStatusView, dataStatusForModel, type StoredRun } from "./view";

/**
 * THE BCS NIGHTLY RUN STATUS (Pau, 15 Dec 2026): the server's payload read, masked and merged, and the Data status
 * panel's view. The payload below is the server's status file as Pau sent it.
 */
const PAUS_PAYLOAD = {
  type: "bcs_status",
  status: "PASS",
  reason: "",
  asof: "2026-12-13",
  run: "2026-12-15_1716",
  finished_at: "2026-12-15 17:19:22 PHT",
  steps: "domo:FAIL(2) woven:OK revel_intake:OK(14) build:OK finished:OK bubbles_parser:OK send:enabled=0",
  warnings: "domo_export_rc_2",
};
const RECEIVED = new Date("2026-12-15T09:19:30Z");

describe("the server's status payload", () => {
  it("reads Pau's example: run id, as-of, Manila times, one row per step", () => {
    const record = parseBcsStatus(PAUS_PAYLOAD, RECEIVED);
    expect(record.run_id).toBe("2026-12-15_1716");
    expect(record.status).toBe("PASS");
    expect(record.reason).toBeNull();
    expect(record.asof_date).toBe("2026-12-13");
    expect(record.started_at).toBe("2026-12-15T09:16:00.000Z"); // 5:16 PM Manila, from the run id
    expect(record.finished_at).toBe("2026-12-15T09:19:22.000Z");
    expect(record.warnings).toBe("domo_export_rc_2");
    expect(record.steps.map((step) => [step.name, step.result, step.detail])).toEqual([
      ["domo", "FAIL", "2"],
      ["woven", "OK", null],
      ["revel_intake", "OK", "14"],
      ["build", "OK", null],
      ["finished", "OK", null],
      ["bubbles_parser", "OK", null],
      ["send", "DISABLED", "enabled=0"],
    ]);
  });

  it("treats every payload time as Manila, whatever the label says (the server can print PST)", () => {
    expect(parseManilaTime("2026-12-15 17:19:22 PST")).toBe("2026-12-15T09:19:22.000Z");
    expect(parseManilaTime("2026-12-15 17:19:22")).toBe("2026-12-15T09:19:22.000Z");
    expect(parseManilaTime("2026-12-15T17:19:22+08:00")).toBe("2026-12-15T09:19:22.000Z");
    expect(parseManilaTime("2026-12-15T09:19:22Z")).toBe("2026-12-15T09:19:22.000Z");
    expect(parseManilaTime("yesterday")).toBeNull();
    expect(runIdStartTime("2026-12-15_2030")).toBe("2026-12-15T12:30:00.000Z");
    expect(runIdStartTime("test-run")).toBeNull();
  });

  it("ignores unknown fields and keeps unknown steps", () => {
    const record = parseBcsStatus({ ...PAUS_PAYLOAD, server_version: "2.1", steps: `${PAUS_PAYLOAD.steps} archive:OK` }, RECEIVED);
    expect(record.steps.at(-1)).toMatchObject({ name: "archive", result: "OK" });
    expect(record.raw.server_version).toBe("2.1");
  });

  it("reads a structured steps_detail array, with log tails", () => {
    const record = parseBcsStatus(
      {
        ...PAUS_PAYLOAD,
        status: "FAIL",
        steps_detail: [
          { name: "domo", result: "FAIL", detail: "2", started_at: "2026-12-15 17:16:05 PHT", finished_at: "2026-12-15 17:17:40 PHT", log_tail: "export failed rc=2\n" },
        ],
      },
      RECEIVED,
    );
    const domo = record.steps.find((step) => step.name === "domo")!;
    expect(domo).toMatchObject({ result: "FAIL", detail: "2", started_at: "2026-12-15T09:16:05.000Z", finished_at: "2026-12-15T09:17:40.000Z" });
    expect(domo.log_tail).toContain("export failed rc=2");
    expect(JSON.stringify(record.raw)).not.toContain("log_tail");
  });

  it("refuses what is not a status: no run id, another type, an unknown status", () => {
    expect(() => parseBcsStatus({ ...PAUS_PAYLOAD, run: undefined }, RECEIVED)).toThrow(BcsStatusError);
    expect(() => parseBcsStatus({ ...PAUS_PAYLOAD, run: "  " }, RECEIVED)).toThrow(/run/);
    expect(() => parseBcsStatus({ ...PAUS_PAYLOAD, run: "../../etc" }, RECEIVED)).toThrow(BcsStatusError);
    expect(() => parseBcsStatus({ ...PAUS_PAYLOAD, type: "file" }, RECEIVED)).toThrow(BcsStatusError);
    expect(() => parseBcsStatus({ ...PAUS_PAYLOAD, status: "MAYBE" }, RECEIVED)).toThrow(BcsStatusError);
    expect(() => parseBcsStatus([PAUS_PAYLOAD], RECEIVED)).toThrow(BcsStatusError);
  });

  it("a RUNNING update keeps its current step and has no finish time", () => {
    const record = parseBcsStatus({ type: "bcs_status", status: "RUNNING", run: "2026-12-15_2030", current_step: "woven", steps: "domo:OK woven:RUNNING", finished_at: "2026-12-15 20:31:00 PHT" }, RECEIVED);
    expect(record).toMatchObject({ status: "RUNNING", current_step: "woven", finished_at: null });
    expect(parseStepsString("woven:RUNNING")[0].result).toBe("RUNNING");
  });
});

describe("masking and capping logs", () => {
  it("masks passwords, tokens, Bearer headers, URL credentials and long keys, and hides .env paths", () => {
    const masked = maskSecrets(
      [
        "login password=hunter2 user=bowen",
        "Authorization: Bearer sk_live_abcdefghijklmnop",
        "token=abc123 api_key: 'quoted secret'",
        "fetching https://bcs:s3cret@reports.example.com/x",
        "key AKIAABCDEFGHIJKLMNOP1234567890ABCDEFGH used",
        "loaded /srv/bcs/.env.production ok",
        "C:\\bcs\\.env read",
      ].join("\n"),
    );
    for (const secret of ["hunter2", "sk_live_abcdefghijklmnop", "abc123", "quoted secret", "s3cret", "AKIAABCDEFGHIJKLMNOP1234567890ABCDEFGH", "/srv/bcs/.env", "C:\\bcs\\.env"]) {
      expect(masked).not.toContain(secret);
    }
    expect(masked).toContain("user=bowen");
    expect(masked).toContain("reports.example.com/x");
    expect(masked).toContain("[path hidden]");
  });

  it("leaves ordinary log lines alone", () => {
    const line = "2026-12-15 17:16:05 domo export rc=2 rows=0 store=0264";
    expect(maskSecrets(line)).toBe(line);
  });

  it("caps a log tail at 8 KB, keeping the newest lines, with a (truncated) note", () => {
    const lines = Array.from({ length: 600 }, (_, index) => `line ${String(index).padStart(4, "0")} ${"x".repeat(20)}`).join("\n");
    const tail = cleanLogTail(lines);
    expect(new TextEncoder().encode(tail).length).toBeLessThanOrEqual(LOG_TAIL_MAX_BYTES);
    expect(tail.startsWith("(truncated)\n")).toBe(true);
    expect(tail).toContain("line 0599");
    expect(tail).not.toContain("line 0000");
    expect(cleanLogTail("short\n")).toBe("short\n");
  });

  it("masks log tails before they are stored", () => {
    const record = parseBcsStatus({ ...PAUS_PAYLOAD, steps_detail: [{ name: "send", result: "FAIL", log_tail: "curl -H 'Authorization: Bearer abcdefghijklmnopqrstuvwxyz0123'" }] }, RECEIVED);
    expect(record.steps.find((step) => step.name === "send")!.log_tail).not.toContain("abcdefghijklmnopqrstuvwxyz0123");
  });
});

describe("repeated POSTs for one run", () => {
  it("update the run in place: later results win, earlier log tails and times are kept", () => {
    const start = parseBcsStatus({ type: "bcs_status", status: "RUNNING", run: "2026-12-15_2030", current_step: "domo", steps_detail: [{ name: "domo", result: "RUNNING", started_at: "2026-12-15 20:30:05" }] }, RECEIVED);
    const failed = parseBcsStatus({ type: "bcs_status", status: "RUNNING", run: "2026-12-15_2030", current_step: "woven", steps_detail: [{ name: "domo", result: "FAIL", detail: "2", log_tail: "rc=2" }] }, RECEIVED);
    const merged = mergeRun(start, failed);
    expect(merged.steps.find((step) => step.name === "domo")).toMatchObject({ result: "FAIL", detail: "2", started_at: "2026-12-15T12:30:05.000Z", log_tail: "rc=2" });
    const done = mergeRun(merged, parseBcsStatus({ ...PAUS_PAYLOAD, run: "2026-12-15_2030", status: "FAIL" }, RECEIVED));
    expect(done.status).toBe("FAIL");
    expect(done.steps.find((step) => step.name === "domo")!.log_tail).toBe("rc=2");
  });

  it("a late RUNNING retry never reopens a finished run", () => {
    const done = parseBcsStatus(PAUS_PAYLOAD, RECEIVED);
    const late = parseBcsStatus({ type: "bcs_status", status: "RUNNING", run: PAUS_PAYLOAD.run, current_step: "build", steps: "build:RUNNING" }, RECEIVED);
    const merged = mergeRun(done, late);
    expect(merged.status).toBe("PASS");
    expect(merged.current_step).toBeNull();
    expect(merged.steps.find((step) => step.name === "build")!.result).toBe("OK");
  });
});

const stored = (payload: Record<string, unknown>, receivedAt: string): StoredRun => ({ ...parseBcsStatus(payload, new Date(receivedAt)), received_at: receivedAt });

describe("the Data status panel's view", () => {
  it("no status received yet", () => {
    const view = buildDataStatusView([], new Date("2026-12-15T06:00:00Z")); // 2 PM Manila
    expect(view.latest).toBeNull();
    expect(view.recent).toEqual([]);
    expect(view.notReported).toBeNull();
    expect(dataStatusForModel(view, new Date()).nightly_run).toMatch(/No status received yet/);
  });

  it("a RUNNING run: running now, its current step, the steps not started waiting", () => {
    const run = stored({ type: "bcs_status", status: "RUNNING", run: "2026-12-15_2030", current_step: "woven", steps: "domo:OK" }, "2026-12-15T12:34:00Z");
    const view = buildDataStatusView([run], new Date("2026-12-15T12:40:00Z"));
    expect(view.running).toMatchObject({ elapsedMs: 10 * 60 * 1000, stalled: false });
    expect(view.latest!.steps.map((step) => [step.label, step.result])).toEqual([
      ["Domo", "OK"],
      ["Woven", "RUNNING"],
      ["Revel intake", "WAITING"],
      ["Build", "WAITING"],
      ["Finished report", "WAITING"],
      ["Bubbles parser check", "WAITING"],
      ["Send/upload", "WAITING"],
    ]);
  });

  it("stalled after 45 minutes with no update", () => {
    const run = stored({ type: "bcs_status", status: "RUNNING", run: "2026-12-15_2030", current_step: "build" }, "2026-12-15T12:40:00Z");
    expect(buildDataStatusView([run], new Date("2026-12-15T13:25:00Z")).running!.stalled).toBe(false);
    expect(buildDataStatusView([run], new Date("2026-12-15T13:26:00Z")).running!.stalled).toBe(true);
  });

  it("tonight's run hasn't reported by 9:30 PM Manila", () => {
    const lastNight = stored({ ...PAUS_PAYLOAD, run: "2026-12-14_2030" }, "2026-12-14T12:40:00Z");
    expect(buildDataStatusView([lastNight], new Date("2026-12-15T13:29:00Z")).notReported).toBeNull(); // 9:29 PM
    expect(buildDataStatusView([lastNight], new Date("2026-12-15T13:30:00Z")).notReported).toEqual({ night: "tonight", date: "2026-12-15" });
    expect(buildDataStatusView([lastNight], new Date("2026-12-15T18:00:00Z")).notReported).toEqual({ night: "last night", date: "2026-12-15" }); // 2 AM next day
    const tonight = stored({ ...PAUS_PAYLOAD, run: "2026-12-15_2030" }, "2026-12-15T12:40:00Z");
    expect(buildDataStatusView([tonight, lastNight], new Date("2026-12-15T14:00:00Z")).notReported).toBeNull();
  });

  it("the last 7 runs, newest first, with their failed and warning steps", () => {
    const runs = Array.from({ length: 9 }, (_, index) =>
      stored({ ...PAUS_PAYLOAD, run: `2026-12-${String(index + 1).padStart(2, "0")}_2030` }, `2026-12-${String(index + 1).padStart(2, "0")}T12:40:00Z`),
    );
    const view = buildDataStatusView(runs, new Date("2026-12-09T14:00:00Z"));
    expect(view.recent).toHaveLength(7);
    expect(view.recent[0].runId).toBe("2026-12-09_2030");
    expect(view.recent[0].problems).toEqual([{ label: "Domo", result: "FAIL", detail: "2" }]);
    const forModel = JSON.stringify(dataStatusForModel(view, new Date("2026-12-09T14:00:00Z")));
    expect(forModel).toContain("Domo: FAIL (2)");
    expect(forModel).toContain("Send/upload: DISABLED");
  });
});

/**
 * THE FIRST LIVE RUN (15 Dec 2026, run 2026-12-15_2030), as the server sent it. Pau saw Domo's note as "WARN(all"
 * (the space inside the brackets split the step) and a warning code shown as "[masked]" (a long code of short words
 * was taken for a key), and asked: "cant we have a detailed view so they know whats happening".
 */
describe("the first live run (15 Dec 2026)", () => {
  const LIVE = {
    type: "bcs_status",
    status: "PASS",
    reason: "",
    asof: "2026-12-14",
    run: "2026-12-15_2030",
    finished_at: "2026-12-15 20:38:17 PST",
    log: "/opt/bcs/logs/nightly_2026-12-15_2030.log",
    steps: "domo:WARN(all zeros) woven:OK revel_intake:OK(14) build:OK finished:OK bubbles_parser:OK send:enabled=0",
    warnings: "domo_all_zeros woven_labor_plan_2026-12-14_missing",
  };

  it("keeps a bracketed note with spaces in it as one step", () => {
    const record = parseBcsStatus(LIVE, new Date("2026-12-15T13:21:37Z"));
    expect(record.steps.map((step) => [step.name, step.result, step.detail])).toEqual([
      ["domo", "WARN", "all zeros"],
      ["woven", "OK", null],
      ["revel_intake", "OK", "14"],
      ["build", "OK", null],
      ["finished", "OK", null],
      ["bubbles_parser", "OK", null],
      ["send", "DISABLED", "enabled=0"],
    ]);
  });

  it("never masks a long warning code made of short words, and still masks a key", () => {
    expect(parseBcsStatus(LIVE, new Date()).warnings).toBe("domo_all_zeros woven_labor_plan_2026-12-14_missing");
    expect(maskSecrets("rc 3f9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d")).toBe("rc [masked]");
    expect(maskSecrets("key test_k3yLongRandomValue9876543210")).toBe("key [masked]");
  });

  it("says what happened, step by step, in words", () => {
    const run: StoredRun = { ...parseBcsStatus(LIVE, new Date("2026-12-15T13:21:37Z")), received_at: "2026-12-15T13:21:37Z" };
    const latest = buildDataStatusView([run], new Date("2026-12-15T13:30:00Z")).latest!;
    expect(latest.summary).toBe(
      "The report for Dec 14, 2026 was built. It was not sent to Ask Bubbles: the upload is switched off on the BCS server. 1 warning: Domo (all zeros).",
    );
    expect(latest.warningList).toEqual(["Domo all zeros", "Woven labor plan 2026 12 14 missing"]);
    // Last night's row was saved with a code already masked: the list shows only what it can (Pau: "fix it so its not confusing").
    expect(buildDataStatusView([{ ...run, warnings: "domo_all_zeros [masked]" }], new Date("2026-12-15T13:30:00Z")).latest!.warningList).toEqual(["Domo all zeros"]);
    const domo = latest.steps[0];
    expect(domo.does).toBe("Downloads the stores' sales export from Domo.");
    expect(domo.meaning).toBe(
      'Finished with a warning; the run carried on. The server\'s note: "all zeros": the export held only zeros, so its figures may be missing (0) in the report.',
    );
    expect(latest.steps[6].meaning).toBe("Switched off on the BCS server, so nothing was uploaded to Ask Bubbles.");
    expect(latest.steps[2].meaning).toBe("Worked. The server's note: 14.");
  });
});
