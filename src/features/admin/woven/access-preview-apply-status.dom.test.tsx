// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import { WOVEN_SAMPLE_DATASET as SAMPLE } from "@/data/demo/woven";
import type { LastApplyRunState } from "@/lib/employees/woven/access/last-apply-run";

import { AccessPreview } from "./access-preview";
import { sampleAccessPlan } from "./sample-plan";

/**
 * Port from the sibling app. Audit, 28 Nov 2026: "The Access Preview never reads `employee_access_runs` or `employee_access_actions`", so a
 * terminated person whose sign-in was NOT turned off was visible nowhere, and a typo in WOVEN_ACCESS_APPLY_ACTIONS
 * read only as "off (preview only)". The preview now shows the last apply run's real outcome and the refused setting.
 */
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
afterEach(cleanup);

const plan = sampleAccessPlan(SAMPLE);
const renderPreview = (over: { accessMode?: "off" | "shadow" | "apply"; accessModeProblem?: string | null; lastApplyRun?: LastApplyRunState | null }) =>
  render(
    <AccessPreview
      planState={{ state: "ready", plan }}
      accessMode={over.accessMode ?? "apply"}
      accessModeProblem={over.accessModeProblem ?? null}
      lastApplyRun={over.lastApplyRun ?? null}
      actionFilter={null}
      loginEmailDomains={[...SAMPLE.loginEmailDomains]}
      sampleRows={[...SAMPLE.accessPreview]}
      actionsDisabled
    />,
  );

const withGuards = (codes: string[]) => ({ ...plan, guard: { ...plan.guard, mutationsAllowed: codes.length === 0, codes } }) as typeof plan;
const renderWithGuards = (codes: string[], accessMode: "off" | "apply" = "apply") =>
  render(
    <AccessPreview
      planState={{ state: "ready", plan: withGuards(codes) }}
      accessMode={accessMode}
      actionFilter={null}
      loginEmailDomains={[...SAMPLE.loginEmailDomains]}
      sampleRows={[...SAMPLE.accessPreview]}
      actionsDisabled
    />,
  );

/*
 * Audit, 28 Nov 2026: "In production creates_exceed_batch_limit is tripped (48 > 25), so it says 'a run on today's
 * data would apply nothing', while disables do apply. Its 'clear' text still says 'once applying is approved and
 * built'."
 */
describe("the guard banner says what the apply step really does", () => {
  it("only a create-count guard tripped, in apply mode: disables can apply, the guard is listed apart", () => {
    const { container } = renderWithGuards(["creates_exceed_batch_limit"]);
    expect(screen.queryByText("Safety guards: a run on today's data would apply nothing")).toBeNull();
    expect(screen.getByText("Safety guards: disables can apply")).toBeTruthy();
    expect(container.textContent).toContain("would turn off the sign-in of accounts Woven marks Terminated");
    expect(container.textContent).toContain("do not stop a disable");
  });

  it("a guard that does stop disables still says the run would apply nothing", () => {
    renderWithGuards(["terminations_exceed_threshold", "creates_exceed_batch_limit"]);
    expect(screen.getByText("Safety guards: a run on today's data would apply nothing")).toBeTruthy();
  });

  it("clear guards no longer say 'once applying is approved and built'", () => {
    const { container } = renderWithGuards([]);
    expect(screen.getByText("Safety guards: clear")).toBeTruthy();
    expect(container.textContent).not.toContain("once applying is approved and built");
  });
});

const RUN = { startedAt: "2026-11-28T23:17:40Z", finishedAt: "2026-11-28T23:18:40Z", guardCodes: [] as string[] };

describe("the Access Preview shows the last apply run as it really went", () => {
  it("a run whose one disable failed says so, with the failure's code", () => {
    renderPreview({
      lastApplyRun: { state: "ready", run: { ...RUN, status: "completed", applied: 0, failures: [{ code: "DISABLE_TERMINATED:revocation_not_recorded", count: 1 }] } },
    });
    expect(screen.getByText("Last apply run (Nov 28, 2026, 5:17 PM CT): 0 applied, 1 failed")).toBeTruthy();
    expect(screen.getByText("DISABLE_TERMINATED:revocation_not_recorded × 1")).toBeTruthy();
  });

  it("an aborted run says nothing was applied, and names the guard", () => {
    renderPreview({ lastApplyRun: { state: "ready", run: { ...RUN, status: "aborted", guardCodes: ["terminations_exceed_threshold"], applied: 0, failures: [] } } });
    expect(screen.getByText(/stopped by a safety guard — nothing was applied/)).toBeTruthy();
    expect(screen.getByText("Guard: terminations_exceed_threshold")).toBeTruthy();
  });

  it("a clean run says how many applied and that none failed", () => {
    renderPreview({ lastApplyRun: { state: "ready", run: { ...RUN, status: "completed", applied: 2, failures: [] } } });
    expect(screen.getByText("Last apply run (Nov 28, 2026, 5:17 PM CT): 2 applied, none failed")).toBeTruthy();
  });

  it("a history that could not be read is said, never shown as 'no run'", () => {
    renderPreview({ lastApplyRun: { state: "unavailable" } });
    expect(screen.getByText("Last apply run: could not be read")).toBeTruthy();
  });

  it("a refused WOVEN_ACCESS_APPLY_ACTIONS is said, not just 'off (preview only)'", () => {
    renderPreview({ accessMode: "off", accessModeProblem: "WOVEN_ACCESS_APPLY_ACTIONS may name only … Access mode was treated as off." });
    expect(screen.getByText("The access mode is off because its settings were refused")).toBeTruthy();
    expect(screen.getByText(/Access mode was treated as off/)).toBeTruthy();
  });

  it("mode off with no run and no problem: unchanged, nothing extra", () => {
    renderPreview({ accessMode: "off", lastApplyRun: { state: "ready", run: null } });
    expect(screen.queryByText(/Last apply run/)).toBeNull();
    expect(screen.queryByText(/settings were refused/)).toBeNull();
  });
});
