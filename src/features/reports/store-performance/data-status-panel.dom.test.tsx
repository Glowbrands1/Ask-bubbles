// @vitest-environment jsdom
import * as React from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { parseBcsStatus } from "@/lib/reporting/bcs-status/parse";
import { buildDataStatusView, type DataStatusView, type StoredRun } from "@/lib/reporting/bcs-status/view";

import { DataStatusPanel, POLL_MS } from "./data-status-panel";

/**
 * THE DATA STATUS PANEL (Reports > Store Performance, administrators; Pau, 15 Dec 2026): what an administrator sees
 * of the BCS nightly run, live while it runs. The route is replaced by a scripted fetch.
 */

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const run = (payload: Record<string, unknown>, receivedAt: string): StoredRun => ({ ...parseBcsStatus(payload, new Date(receivedAt)), received_at: receivedAt });
const BASE = { type: "bcs_status", run: "2026-12-15_2030", asof: "2026-12-14" };

function serve(views: DataStatusView[]) {
  let call = 0;
  const fetchMock = vi.fn(async () => {
    const view = views[Math.min(call, views.length - 1)];
    call += 1;
    return new Response(JSON.stringify({ status: "ok", view, now: "2026-12-15T12:40:00Z" }), { status: 200 });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("Data status panel", () => {
  it("says so when no status has been received yet, with no empty table", async () => {
    serve([buildDataStatusView([], new Date("2026-12-15T06:00:00Z"))]);
    render(<DataStatusPanel />);
    expect(await screen.findByText("No status received yet.")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("shows the latest run, colours only OK green and FAIL red, and opens a failed step's log with Copy", async () => {
    const failed = run(
      {
        ...BASE,
        status: "FAIL",
        reason: "domo export failed",
        finished_at: "2026-12-15 20:41:00 PHT",
        steps: "domo:FAIL(2) woven:OK revel_intake:WARN(late) build:OK finished:OK bubbles_parser:OK send:enabled=0",
        steps_detail: [{ name: "domo", result: "FAIL", detail: "2", log_tail: "domo export rc=2\npassword=hunter2" }],
      },
      "2026-12-15T12:41:05Z",
    );
    serve([buildDataStatusView([failed], new Date("2026-12-15T12:45:00Z"))]);
    const writeText = vi.fn(async () => {});
    Object.assign(navigator, { clipboard: { writeText } });
    render(<DataStatusPanel />);

    expect(await screen.findByText("Data status")).toBeTruthy();
    expect(screen.getByText(/domo export failed/)).toBeTruthy();
    expect(screen.getAllByText("Dec 14, 2026")).toHaveLength(2); // the latest run and its row in the last 7
    expect(screen.getAllByText(/PHT/).length).toBeGreaterThan(0);

    const steps = screen.getAllByRole("listitem");
    expect(steps.map((item) => item.textContent?.replace(/\s+/g, " ").trim())).toEqual([
      "DomoFAIL2Copydomo export rc=2\npassword=[masked]".replace(/\s+/g, " "),
      "WovenOK",
      "Revel intakeWARNlate",
      "BuildOK",
      "Finished reportOK",
      "Bubbles parser checkOK",
      "Send/uploadDISABLEDenabled=0",
    ]);
    expect(screen.getAllByText("FAIL")[0].className).toContain("text-measure-flagged-foreground");
    expect(screen.getAllByText("OK")[0].className).toContain("text-green-700");
    expect(screen.getByText("WARN").className).not.toMatch(/green|flagged/);
    expect(screen.getByText("DISABLED").className).not.toMatch(/green|flagged/);

    // The failed step starts open; it closes and opens again.
    const toggle = screen.getByRole("button", { name: /Domo/ });
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: /Copy/ }));
    expect(writeText).toHaveBeenCalledWith("domo export rc=2\npassword=[masked]");
    fireEvent.click(toggle);
    expect(screen.queryByText(/domo export rc=2/)).toBeNull();

    // Last 7 runs.
    expect(screen.getByRole("table")).toBeTruthy();
    expect(screen.getByText("Domo FAIL (2), Revel intake WARN (late)")).toBeTruthy();
  });

  it("an admin watches a run live: Running now, step by step, then FAIL, and polling stops", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const at = (iso: string) => new Date(iso);
    const views = [
      buildDataStatusView([run({ ...BASE, status: "RUNNING", current_step: "domo" }, "2026-12-15T12:30:10Z")], at("2026-12-15T12:31:00Z")),
      buildDataStatusView([run({ ...BASE, status: "RUNNING", current_step: "woven", steps: "domo:OK" }, "2026-12-15T12:33:00Z")], at("2026-12-15T12:33:10Z")),
      buildDataStatusView(
        [run({ ...BASE, status: "FAIL", steps: "domo:OK woven:FAIL(401)", steps_detail: [{ name: "woven", result: "FAIL", detail: "401", log_tail: "woven login refused" }] }, "2026-12-15T12:35:00Z")],
        at("2026-12-15T12:35:10Z"),
      ),
    ];
    const fetchMock = serve(views);
    render(<DataStatusPanel />);

    expect(await screen.findByText("Running now")).toBeTruthy();
    expect(screen.getByText(/current step: Domo/)).toBeTruthy();
    expect(screen.getAllByText("waiting")).toHaveLength(6);

    await act(async () => void (await vi.advanceTimersByTimeAsync(POLL_MS)));
    expect(screen.getByText(/current step: Woven/)).toBeTruthy();
    expect(screen.getAllByText("waiting")).toHaveLength(5);

    await act(async () => void (await vi.advanceTimersByTimeAsync(POLL_MS)));
    expect(screen.queryByText("Running now")).toBeNull();
    expect(screen.getByText("woven login refused")).toBeTruthy();
    const calls = fetchMock.mock.calls.length;
    await act(async () => void (await vi.advanceTimersByTimeAsync(POLL_MS * 3)));
    expect(fetchMock.mock.calls.length).toBe(calls);
  });

  it("a run with no update for 45 minutes reads Stalled?", async () => {
    serve([buildDataStatusView([run({ ...BASE, status: "RUNNING", current_step: "build" }, "2026-12-15T12:40:00Z")], new Date("2026-12-15T13:30:00Z"))]);
    render(<DataStatusPanel />);
    expect(await screen.findByText(/Stalled\? No update since/)).toBeTruthy();
  });

  it("tonight's run hasn't reported by 9:30 PM PHT", async () => {
    serve([buildDataStatusView([run({ ...BASE, run: "2026-12-14_2030", status: "PASS" }, "2026-12-14T12:40:00Z")], new Date("2026-12-15T13:45:00Z"))]);
    render(<DataStatusPanel />);
    expect(await screen.findByText(/Tonight's run hasn.t reported yet/)).toBeTruthy();
  });

  it("an error from the route (a non-administrator's 403) shows no status", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "Your role does not have permission to do that." }), { status: 403 })));
    render(<DataStatusPanel />);
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.queryByText("Running now")).toBeNull();
  });
});
