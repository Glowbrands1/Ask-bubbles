// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { SaveOutcome } from "@/features/l10/data.server";
import type { Roster } from "@/features/l10/lib/config";
import type { LoadedMeeting, MeetingInfo } from "@/features/l10/lib/types";
import type { EndFn } from "./_components/Conclude";
import { MeetingView } from "./MeetingView";
import type { LoadFn, SaveFn } from "./useMeetingSync";

vi.mock("canvas-confetti", () => ({ default: vi.fn() }));

/*
 * The DM L10 tab renders the Leadership Hub's meeting page (copied as it is) on the Hub's own record. Invented
 * people and data only: the real roster comes from the Hub at request time.
 */
const info: MeetingInfo = { key: "bcs-dm", name: "BCS DM L10", team: "BCS District Managers", cadence: "Tuesdays · 90 min", description: "" };
const roster: Roster = {
  members: [
    { first: "Avery", name: "Avery Quill", role: "Visionary" },
    { first: "Bo", name: "Bo Lark", role: "Integrator" },
    { first: "Cy", name: "Cy Marlow", role: "" },
  ],
  leader: "Bo Lark",
};
const viewer = { id: "hub-user-1", label: "avery.quill@example.test", name: "Avery" };
const loaded = (version = 3, doc: Record<string, unknown> = { attendees: [{ id: "att-avery", name: "Avery Quill", role: "Visionary", shared: true, rating: null }] }): LoadedMeeting => ({ version, updatedAt: null, doc });
const HUB = "https://hub.example.test/meetings/bcs-dm";

/*
 * A meeting that is not Bloom-style (the Hub's standard page, with the round-robin check-off): the BCS DM L10 has none
 * since 17 Nov 2026, so the tests of the Hub's round-robin mechanism run on this one. Invented details.
 */
// Was the BCS GM L10 until 17 Nov 2026, when it became Bloom-style like the DM L10 (no round-robin either).
const standardInfo: MeetingInfo = { ...info, key: "maintenance", name: "Maintenance L10" };

function renderView(over: { info?: MeetingInfo; save?: SaveFn; load?: LoadFn; initial?: LoadedMeeting; pollMs?: number; roster?: Roster; mentionPeople?: { id: string; name: string }[]; end?: EndFn } = {}) {
  return render(
    <MeetingView
      info={over.info ?? info}
      initial={over.initial ?? loaded()}
      save={over.save ?? (vi.fn() as unknown as SaveFn)}
      end={over.end ?? (vi.fn() as unknown as EndFn)}
      load={over.load}
      viewer={viewer}
      roster={over.roster ?? roster}
      mentionPeople={over.mentionPeople}
      hubMeetingUrl={HUB}
      pollMs={over.pollMs ?? 0}
      debounceMs={0}
      today="2026-11-13"
      dateLabel="Fri, Nov 13"
    />,
  );
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/** An edit on any page of the BCS DM L10: an issue added with the floating New Issue button. */
function addIssue(title: string, owner?: string) {
  fireEvent.click(screen.getByRole("button", { name: "+ New Issue" }));
  const form = within(screen.getByRole("form", { name: "New Issue" }));
  if (owner) fireEvent.change(form.getByLabelText("Issue owner"), { target: { value: owner } });
  fireEvent.change(form.getByRole("textbox", { name: "New Issue" }), { target: { value: title } });
  fireEvent.submit(screen.getByRole("form", { name: "New Issue" }));
}

describe("the DM L10 page in Ask Bubbles", () => {
  it("has the Hub's header: title, team and cadence, leader, Export PDF, History, Start meeting, signed-in name, save status", () => {
    renderView();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("BCS DM L10");
    expect(document.body.textContent).toContain("Fri, Nov 13 · BCS District Managers · Tuesdays · 90 min · Usually led by Bo Lark");
    expect(screen.getByRole("link", { name: "Export PDF" }).getAttribute("href")).toBe("/meetings/bcs-dm/report");
    expect(screen.getByRole("link", { name: "History" }).getAttribute("href")).toBe("/meetings/bcs-dm/history");
    expect(screen.getByRole("button", { name: "Start meeting" })).toBeTruthy();
    expect(screen.getByTestId("signed-in-as").textContent).toContain("Avery");
    expect(screen.getByTestId("save-status").textContent).toBe("All changes saved");
  });

  it("links to the same meeting in the Leadership Hub", () => {
    renderView();
    const link = screen.getByTestId("open-in-hub");
    expect(link.getAttribute("href")).toBe(HUB);
    expect(link.getAttribute("target")).toBe("_blank");
  });

  it("has the standard L10 agenda with times when the Hub sends none, and no Reference links", () => {
    renderView();
    const agenda = within(screen.getByRole("region", { name: "Agenda" }));
    const items = agenda.getAllByRole("listitem").map((li) => li.textContent);
    // Ask Bubbles: Ask Sunny's test checks the STC DM L10's own agenda here. This copy keeps none of that meeting's
    // exceptions (lib/config.ts), so a roster without an agenda runs the Hub's standard L10 agenda.
    // Changed on purpose 17 Nov 2026: the BCS DM L10 shows its segue as "Recap" (lib/config.ts SECTION_TITLE).
    expect(items).toEqual([
      "1 · Recap5m",
      "2 · Scorecard5m",
      "3 · Rock Review5m",
      "4 · Customer / Employee Headlines5m",
      "5 · To-Do List5m",
      "6 · IDS · Issues60m",
      "7 · Conclude5m",
    ]);
    // The BCS DM L10 has no Reference (the owner's decision, 15 Nov 2026), so no Business Plan or chart.
    expect(agenda.queryByText("REFERENCE")).toBeNull();
    expect(agenda.queryByRole("button", { name: "Business Plan" })).toBeNull();
    expect(agenda.queryByRole("button", { name: "Accountability Chart" })).toBeNull();
    expect(screen.getByTestId("section-position").textContent).toBe("Section 1 of 7");
  });

  // Since 17 Nov 2026 only meetings that are not Bloom-style have the round-robin (see "Marissa's email" below).
  it("the round-robin is the Hub's roster, with seat titles, and the saved check-offs", () => {
    renderView({ info: standardInfo });
    const text = document.body.textContent ?? "";
    for (const person of ["Avery Quill", "Bo Lark", "Cy Marlow", "Visionary", "Integrator"]) expect(text).toContain(person);
    expect(text).toContain("1/3 shared");
  });

  // Changed on purpose 17 Nov 2026: the edit is a new issue (the BCS DM L10 no longer has the round-robin check-off).
  it("an edit saves to the Hub on top of the version it was based on", async () => {
    const save = vi.fn(async (): Promise<SaveOutcome> => ({ ok: true, version: 4, updatedAt: "t" }));
    renderView({ save: save as unknown as SaveFn });
    addIssue("Late truck", "Bo Lark");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(1)); // waits for the debounced save, not a fixed 20 ms (slow under a loaded parallel run)
    const [key, version, doc] = save.mock.calls[0] as unknown as [string, number, { issues: { title: string; owner?: string }[] }];
    expect(key).toBe("bcs-dm");
    expect(version).toBe(3);
    expect(doc.issues.at(-1)).toMatchObject({ title: "Late truck", owner: "Bo Lark" });
    await vi.waitFor(() => expect(screen.getByTestId("save-status").textContent).toBe("All changes saved"));
  });

  it("an edit made in the Hub shows up here on the next refresh (polling the same record)", async () => {
    vi.useFakeTimers();
    const load = vi.fn(async () => ({ ok: true as const, loaded: loaded(5, { attendees: [{ id: "att-cy", name: "Cy Marlow", role: "", shared: true, rating: null }] }) }));
    // The round-robin's check-offs show the Hub's edit (on a meeting that has one: see standardInfo).
    renderView({ info: standardInfo, load: load as unknown as LoadFn, pollMs: 4000 });
    expect(document.body.textContent).toContain("1/3 shared");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4100);
    });
    expect(load).toHaveBeenCalledWith("maintenance");
    // Cy is now checked off (the Hub's edit), Avery no longer (the Hub's document replaced it).
    const cy = screen.getByRole("button", { name: /Cy Marlow/ });
    expect(cy?.getAttribute("aria-pressed")).toBe("true");
  });

  // Changed on purpose 15 Nov 2026, then 17 Nov 2026: the BCS DM L10's pages are laid out like Bloom Growth's, so the
  // floating Add to IDS button became the New Issue bar; after the first meeting the team asked for a button again,
  // which opens the New Issue window (owner, issue) instead of the Add to IDS one.
  it("has the New Issue button in place of the floating Add to IDS button", () => {
    renderView();
    expect(screen.queryByRole("button", { name: /^Add to IDS/ })).toBeNull();
    expect(screen.getByRole("button", { name: "+ New Issue" }).hasAttribute("data-page-fab")).toBe(true);
    expect(screen.queryByRole("form", { name: "New Issue" })).toBeNull();
  });

  it("IDS has Short term, Long-term and Recently solved tabs, as in the Hub", () => {
    const issues = [
      { id: "i1", title: "Weekly issue", notes: "", resolved: false },
      { id: "i2", title: "Parked issue", notes: "", resolved: false, term: "long" },
      { id: "i3", title: "Older solved", notes: "", resolved: true, resolvedAt: "2026-11-01T12:00:00.000Z" },
      { id: "i4", title: "Newer solved", notes: "", resolved: true, resolvedAt: "2026-11-10T12:00:00.000Z" },
    ];
    renderView({ initial: loaded(3, { issues }) });
    fireEvent.click(screen.getByRole("button", { name: /\d · IDS · Issues/ }));
    expect(screen.getByRole("tab", { name: "Short term (1)" }).getAttribute("aria-selected")).toBe("true");
    expect(within(screen.getByRole("list", { name: "Open issues" })).getByText("Weekly issue")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Long-term (1)" }));
    expect(within(screen.getByRole("list", { name: "Long-term issues" })).getByText("Parked issue")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Recently solved (2)" }));
    const solved = within(screen.getByRole("list", { name: "Solved issues" })).getAllByRole("listitem");
    expect(solved.map((li) => li.textContent)).toEqual([expect.stringContaining("Newer solved"), expect.stringContaining("Older solved")]);
  });

  it("IDS has no ranking: no top-three table, no Rank buttons, no Priority badges (even on issues ranked in the Hub)", () => {
    const issues = [{ id: "i1", title: "Weekly issue", notes: "", resolved: false, votes: { "hub-user-2": { rank: 1, name: "Bo" } } }];
    renderView({ initial: loaded(3, { issues }) });
    // Any position: a meeting without Headlines has IDS at item 5 (6 elsewhere).
    fireEvent.click(screen.getByRole("button", { name: /\d · IDS · Issues/ }));
    expect(screen.queryByRole("region", { name: "Everyone's top three" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Rank by you/ })).toBeNull();
    expect(screen.queryByTestId("room-rank")).toBeNull();
    expect(document.body.textContent).not.toContain("Rank your top three");
    expect(within(screen.getByRole("list", { name: "Open issues" })).getByRole("button", { name: "Solve Weekly issue" })).toBeTruthy();
  });
});

describe("saving: the page says saved only when the Hub has saved it", () => {
  it("shows Saving… while the Hub has not answered, and All changes saved only after it confirms", async () => {
    let answer!: (o: SaveOutcome) => void;
    const save = vi.fn(() => new Promise<SaveOutcome>((r) => (answer = r)));
    renderView({ save: save as unknown as SaveFn });
    addIssue("Late truck");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId("save-status").textContent).toBe("Saving…");
    await act(async () => {
      answer({ ok: true, version: 4, updatedAt: "t" });
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(screen.getByTestId("save-status").textContent).toBe("All changes saved");
  });

  it("a failed save says so with the Hub's reason and Try again; Try again saves the same change", async () => {
    const save = vi
      .fn<() => Promise<SaveOutcome>>()
      .mockResolvedValueOnce({ ok: false, kind: "unavailable", message: "The Leadership Hub could not be reached. Your change is kept on this page." })
      .mockResolvedValueOnce({ ok: true, version: 4, updatedAt: "t" });
    renderView({ save: save as unknown as SaveFn });
    addIssue("Late truck");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    // Waits for the failed save rather than relying on the 20 ms sleep alone (as in Ask Sunny #1038).
    await vi.waitFor(() => expect(screen.getByTestId("save-status").getAttribute("data-status")).toBe("failed"));
    const status = screen.getByTestId("save-status");
    expect(status.textContent).toContain("Not saved: The Leadership Hub could not be reached.");
    expect(status.textContent).not.toContain("All changes saved");
    await act(async () => {
      fireEvent.click(within(status).getByRole("button", { name: "Try again" }));
      await new Promise((r) => setTimeout(r, 20));
    });
    await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    const [, version, doc] = save.mock.calls[1] as unknown as [string, number, { issues: { title: string }[] }];
    expect(version).toBe(3);
    expect(doc.issues.at(-1)?.title).toBe("Late truck");
    await vi.waitFor(() => expect(screen.getByTestId("save-status").textContent).toBe("All changes saved"));
  });

  it("a save the Hub refuses as stale is merged with the latest and saved on top of it (never overwrites)", async () => {
    const latest = loaded(7, { attendees: [{ id: "att-avery", name: "Avery Quill", role: "Visionary", shared: true, rating: null }], cascade: "Staffing first" });
    const save = vi
      .fn<() => Promise<SaveOutcome>>()
      .mockResolvedValueOnce({ ok: false, kind: "stale", latest })
      .mockResolvedValueOnce({ ok: true, version: 8, updatedAt: "t" });
    renderView({ save: save as unknown as SaveFn });
    addIssue("Late truck");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    const [, version, doc] = save.mock.calls[1] as unknown as [string, number, { cascade?: string; issues: { title: string }[] }];
    expect(version).toBe(7);
    expect(doc.cascade).toBe("Staffing first"); // the other person's edit is kept
    expect(doc.issues.map((i) => i.title)).toContain("Late truck"); // and so is this one
    await waitFor(() => expect(screen.getByTestId("save-status").textContent).toBe("All changes saved"));
  });
});

describe("the agenda, hints and roster come from the Hub (as in Ask Sunny)", () => {
  const hubAgenda = [
    { key: "business-best", title: "Segue · Store Win", minutes: 5 },
    { key: "scorecard", title: "Scorecard", minutes: 5 },
    { key: "rocks", title: "Rock Review", minutes: 5 },
    { key: "todos", title: "To-Do List", minutes: 5 },
    { key: "ids", title: "IDS · Issues", minutes: 65 },
    { key: "conclude", title: "Conclude", minutes: 5 },
  ] as Roster["agenda"];

  it("runs the agenda and hints the Hub sends (a change in the Hub reaches this page with no Ask Bubbles deploy)", () => {
    // A title only the Hub knows proves the page uses the Hub's agenda, not its own copy.
    // Changed on purpose 17 Nov 2026: the hint is the Scorecard's, since the BCS DM L10's segue has its own (no check-off).
    renderView({ roster: { ...roster, agenda: hubAgenda!.map((a) => (a.key === "scorecard" ? { ...a, title: "Scorecard (from the Hub)" } : a)), hints: { scorecard: "Hint from the Hub." } } });
    const items = within(screen.getByRole("region", { name: "Agenda" })).getAllByRole("listitem").map((li) => li.textContent);
    // Changed on purpose 17 Nov 2026: the BCS DM L10's segue shows as "Recap" whatever the Hub calls it.
    expect(items).toEqual(["1 · Recap5m", "2 · Scorecard (from the Hub)5m", "3 · Rock Review5m", "4 · To-Do List5m", "5 · IDS · Issues65m", "6 · Conclude5m"]);
    fireEvent.click(within(screen.getByRole("region", { name: "Agenda" })).getByRole("button", { name: /Scorecard/ }));
    expect(document.body.textContent).toContain("Hint from the Hub.");
    expect(document.body.textContent).not.toContain("Headlines");
  });

  it("falls back to its copy of the Hub's config when the Hub's agenda is malformed", () => {
    renderView({ roster: { ...roster, agenda: [{ key: "nope", title: 3, minutes: -1 }] as unknown as Roster["agenda"] } });
    expect(within(screen.getByRole("region", { name: "Agenda" })).getAllByRole("listitem")).toHaveLength(7);
    // Changed on purpose 17 Nov 2026: the copy's segue hint mentions the check-off the BCS DM L10 no longer has, so the
    // fallback is shown with the Scorecard's hint.
    fireEvent.click(within(screen.getByRole("region", { name: "Agenda" })).getByRole("button", { name: /Scorecard/ }));
    expect(document.body.textContent).toContain("Any metric off track from goal for two weeks becomes an issue.");
  });

  it("someone the Hub no longer lists is hidden, never deleted: a check-off saves their row untouched", async () => {
    const hidden = { id: "att-dex", name: "Dex Rowan", role: "", shared: true, rating: 9 };
    const save = vi.fn(async (): Promise<SaveOutcome> => ({ ok: true, version: 4, updatedAt: "t" }));
    // On a meeting with the round-robin (see standardInfo).
    renderView({ info: standardInfo, save: save as unknown as SaveFn, roster: { ...roster, agenda: hubAgenda }, initial: loaded(3, { attendees: [{ id: "att-avery", name: "Avery Quill", role: "Visionary", shared: true, rating: null }, hidden] }) });
    expect(document.body.textContent).not.toContain("Dex Rowan");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Bo Lark/ }));
      await new Promise((r) => setTimeout(r, 20));
    });
    await vi.waitFor(() => expect(save).toHaveBeenCalled());
    const [, , doc] = save.mock.calls[0] as unknown as [string, number, { attendees: { name: string }[] }];
    expect(doc.attendees.map((a) => a.name)).toEqual(["Avery Quill", "Bo Lark", "Cy Marlow", "Dex Rowan"]);
    expect(doc.attendees.find((a) => a.name === "Dex Rowan")).toEqual(hidden);
  });

  it("an issue someone adds saves their full name, so their initials show on it", async () => {
    const save = vi.fn().mockResolvedValue({ ok: true, version: 4, updatedAt: "2026-11-14T00:00:00Z" } satisfies SaveOutcome);
    renderView({ save: save as unknown as SaveFn, initial: loaded(3, { issues: [] }), mentionPeople: [{ id: "hub-user-1", name: "Avery Quill" }] });
    fireEvent.click(screen.getByRole("button", { name: /IDS · Issues/ }));
    fireEvent.change(screen.getByLabelText("Identify a new issue"), { target: { value: "New onboarding process" } });
    fireEvent.click(screen.getByRole("button", { name: "Add issue" }));
    // Changed on purpose 15 Nov 2026: on the Bloom-style page the IDS quick-add has an owner picker, which starts on the
    // person adding, so the row shows the owner's initials (here the same person) instead of "Added by".
    expect(within(screen.getByRole("list", { name: "Open issues" })).getByTitle("Avery Quill").textContent).toBe("AQOwner: Avery Quill");
    await act(async () => {
      await vi.waitFor(() => expect(save).toHaveBeenCalled());
    });
    const doc = save.mock.calls.at(-1)![2] as { issues: { title: string; addedBy?: string }[] };
    expect(doc.issues.at(-1)).toMatchObject({ title: "New onboarding process", addedBy: "Avery Quill" });
  });
});

describe("no Reference for the BCS DM L10 (the owner's decision, 15 Nov 2026)", () => {
  it("a link to a reference view opens the agenda; a leader on the Business Plan is not followed there", () => {
    render(
      <MeetingView info={info} initial={loaded(3, { timer: { started: true, running: true, startedAt: 1, leader: "someone-else", leaderLabel: "x", leaderView: "business-plan", sessionId: "s1" } })} save={vi.fn() as unknown as SaveFn} end={vi.fn() as unknown as EndFn} viewer={viewer} roster={{ ...roster, reference: false }} hubMeetingUrl={HUB} pollMs={0} debounceMs={0} today="2026-11-13" dateLabel="Fri, Nov 13" initialView="business-plan" />,
    );
    expect(screen.queryByRole("heading", { name: "Business Plan" })).toBeNull();
    expect(document.body.textContent).not.toContain("Vision, core values");
    // Changed on purpose 17 Nov 2026: the segue page has no title on this meeting (the owner: "just keep the last
    // weeks feedback"), so the agenda's current step shows where the page opened.
    expect(within(screen.getByRole("region", { name: "Agenda" })).getByRole("button", { name: /Recap/, current: "step" })).toBeTruthy();
  });

  it("the Hub's word that a meeting has no Reference is followed", async () => {
    const { referenceFromRoster } = await import("@/features/l10/lib/config");
    expect(referenceFromRoster("bcs-dm", {})).toBe(false);
    // Changed on purpose 17 Nov 2026: the BCS GM L10 has no Reference either, so a meeting that has one is the Leadership L10.
    expect(referenceFromRoster("leadership", { reference: false })).toBe(false);
    expect(referenceFromRoster("leadership", {})).toBe(true);
    // A Hub that says "true" cannot bring it back for the BCS DM L10.
    expect(referenceFromRoster("bcs-dm", { reference: true })).toBe(false);
  });

  it("its report has no Business Plan or org chart pages", async () => {
    const { reportSections } = await import("@/features/l10/lib/report");
    expect(reportSections("bcs-dm").map((s) => s.title)).toEqual(["Goals", "Issues", "Metrics", "Meeting Recaps"]);
    expect(reportSections("leadership").map((s) => s.title)).toContain("Business Plan"); // Changed on purpose 17 Nov 2026 (was bcs-gm, see below)
  });

  it('the BCS GM L10 has no Reference either: "remove this in BCS GM L10" (the owner, 17 Nov 2026)', async () => {
    const { hasReference, referenceFromRoster } = await import("@/features/l10/lib/config");
    const { reportSections } = await import("@/features/l10/lib/report");
    expect(hasReference("bcs-gm")).toBe(false);
    // A Hub that says "true" cannot bring it back.
    expect(referenceFromRoster("bcs-gm", { reference: true })).toBe(false);
    expect(reportSections("bcs-gm").map((s) => s.title)).not.toContain("Business Plan");
    // The page: no REFERENCE heading, no Business Plan or Accountability Chart links. (The GM L10 itself: standardInfo
    // moved to the Maintenance L10 when the GM L10 became Bloom-style, 17 Nov 2026.)
    renderView({ info: { ...info, key: "bcs-gm", name: "BCS GM L10" } });
    const agenda = within(screen.getByRole("region", { name: "Agenda" }));
    expect(agenda.queryByText("REFERENCE")).toBeNull();
    expect(agenda.queryByRole("button", { name: "Business Plan" })).toBeNull();
    expect(agenda.queryByRole("button", { name: "Accountability Chart" })).toBeNull();
  });
});

describe("IDS: move between the lists from the row, and no headlines where the meeting has none (15 Nov 2026)", () => {
  const issues = [
    { id: "a1", title: "Weekly issue", notes: "", resolved: false },
    { id: "a2", title: "Parked issue", notes: "", resolved: false, term: "long" },
    { id: "a3", title: "Done issue", notes: "", resolved: true, resolvedAt: "2026-11-10T12:00:00.000Z" },
  ];
  const openIds = () => fireEvent.click(screen.getByRole("button", { name: /\d · IDS · Issues/ }));

  it("each open row has Long-term / Short term next to Solve; it moves the issue and the tab counts follow", async () => {
    const save = vi.fn(async (): Promise<SaveOutcome> => ({ ok: true, version: 4, updatedAt: "t" }));
    renderView({ save: save as unknown as SaveFn, initial: loaded(3, { issues }) });
    openIds();
    const shortRow = within(screen.getByRole("list", { name: "Open issues" })).getByRole("listitem");
    const buttons = within(shortRow).getAllByRole("button").map((b) => b.textContent);
    expect(buttons.indexOf("Long-term")).toBe(buttons.indexOf("Solve") + 1);
    expect(buttons.indexOf("Delete")).toBeGreaterThan(buttons.indexOf("Long-term"));
    await act(async () => {
      fireEvent.click(within(shortRow).getByRole("button", { name: "Move to long-term: Weekly issue" }));
    });
    // The debounced save is waited for, not slept for: a fixed sleep failed under load (QA, 15 Nov 2026).
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(screen.getByRole("tab", { name: "Short term (0)" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Long-term (2)" })).toBeTruthy();
    const [, , doc] = save.mock.calls.at(-1) as unknown as [string, number, { issues: { id: string; term?: string }[] }];
    expect(doc.issues.find((i) => i.id === "a1")?.term).toBe("long");
    fireEvent.click(screen.getByRole("tab", { name: "Long-term (2)" }));
    fireEvent.click(within(screen.getByRole("list", { name: "Long-term issues" })).getByRole("button", { name: "Move to short term: Parked issue" }));
    expect(screen.getByRole("tab", { name: "Short term (1)" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Long-term (1)" })).toBeTruthy();
  });

  it("solved rows have no move button", () => {
    renderView({ initial: loaded(3, { issues }) });
    openIds();
    fireEvent.click(screen.getByRole("tab", { name: "Recently solved (1)" }));
    const solved = within(screen.getByRole("list", { name: "Solved issues" })).getByRole("listitem");
    expect(within(solved).queryByRole("button", { name: /^Move to/ })).toBeNull();
  });

  it("Convert to Headline shows only where the meeting's agenda has Headlines (none when the Hub's agenda has none)", () => {
    // Ask Bubbles: Ask Sunny's copy has its DM agenda without Headlines by default; here the Hub serves it (QA, 15 Nov
    // 2026: the BCS DM L10 follows its Bloom agenda, no Headlines), so the test passes such an agenda.
    const noHeadlines = [
      { key: "business-best", title: "Segue · Share", minutes: 5 },
      { key: "scorecard", title: "Metrics", minutes: 5 },
      { key: "rocks", title: "Rocks", minutes: 5 },
      { key: "todos", title: "To-dos", minutes: 5 },
      { key: "ids", title: "IDS · Issues", minutes: 45 },
      { key: "conclude", title: "Wrap-up", minutes: 5 },
    ] as Roster["agenda"];
    renderView({ initial: loaded(3, { issues: [issues[0]] }), roster: { ...roster, agenda: noHeadlines } });
    openIds();
    fireEvent.click(screen.getByRole("button", { name: /Weekly issue/, expanded: false }));
    const detail = within(screen.getByRole("region", { name: "Issue detail" }));
    expect(detail.queryByRole("button", { name: "Headline" })).toBeNull();
    expect(detail.getByRole("button", { name: "To-Do" })).toBeTruthy();
    expect(detail.getByRole("button", { name: "Rock" })).toBeTruthy();
    cleanup();
    // A meeting whose Hub-served agenda has Headlines keeps the button.
    const withHeadlines = [
      { key: "business-best", title: "Segue · Business Best", minutes: 5 },
      { key: "headlines", title: "Customer / Employee Headlines", minutes: 5 },
      { key: "ids", title: "IDS · Issues", minutes: 60 },
      { key: "conclude", title: "Conclude", minutes: 5 },
    ] as Roster["agenda"];
    renderView({ initial: loaded(3, { issues: [issues[0]] }), roster: { ...roster, agenda: withHeadlines } });
    openIds();
    fireEvent.click(screen.getByRole("button", { name: /Weekly issue/, expanded: false }));
    expect(within(screen.getByRole("region", { name: "Issue detail" })).getByRole("button", { name: "Headline" })).toBeTruthy();
  });
});

// The BCS DM L10's pages are laid out like Bloom Growth's (the owner's request, 15 Nov 2026): Meeting Notes under the
// agenda, "Last meeting's summary" on top and the New Issue bar (inline at the top of each page), as in the Hub.
describe("Bloom-style page: what every page shares", () => {
  const recap = {
    id: "r1",
    meeting_key: "bcs-dm",
    session_id: "s1",
    held_at: "2026-11-10T16:00:00Z",
    rating_avg: 8.5,
    attendee_count: 2,
    duration_seconds: 3480,
    cascade: "Share the new schedule",
    attendees: [
      { name: "Avery Quill", rating: 9 },
      { name: "Bo Lark", rating: 8 },
    ],
    open_todos: [],
    resolved_issues: ["Front desk coverage"],
  };

  // Replaces the 15 Nov test of the inline bar ("why is the issue at the bottom? It should be at the top"): the team asked
  // for a button instead after the first meeting (Marissa's email, below).
  it('"Can we remove the issues banner and make it a button like we had on Maddie\'s notion meeting, the banner gets confusing when there is also another spot to add a new to-do or metric." (Marissa, 17 Nov 2026)', () => {
    renderView();
    const agenda = within(screen.getByRole("region", { name: "Agenda" }));
    for (const section of [/Recap/, /Scorecard/, /Rock Review/, /To-Do List/, /IDS/, /Conclude/]) {
      fireEvent.click(agenda.getAllByRole("button", { name: section })[0]);
      // No banner on the page, only the floating button (where Add to IDS sits on the other meetings).
      expect(screen.queryByTestId("new-issue-bar"), `${section}`).toBeNull();
      expect(screen.queryByRole("form", { name: "New Issue" }), `${section}`).toBeNull();
      const button = screen.getByRole("button", { name: "+ New Issue" });
      expect(button.className).toMatch(/\bfixed\b/);
      expect(button.hasAttribute("data-page-fab")).toBe(true);
    }
    // The button, and the "i" shortcut, open the New Issue window with the issue field first.
    fireEvent.click(screen.getByRole("button", { name: "+ New Issue" }));
    const dialog = screen.getByRole("dialog", { name: "New Issue" });
    expect(document.activeElement).toBe(within(dialog).getByRole("textbox", { name: "New Issue" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog", { name: "New Issue" })).toBeNull();
    fireEvent.keyDown(document, { key: "i" });
    expect(screen.getByRole("dialog", { name: "New Issue" })).toBeTruthy();
  });

  it("IDS has one place to add an issue on the page (\"There are two banners to add issues on the page\", Marissa, 17 Nov 2026)", () => {
    renderView();
    fireEvent.click(within(screen.getByRole("region", { name: "Agenda" })).getByRole("button", { name: /IDS/ }));
    expect(screen.getAllByRole("textbox", { name: /issue/i }).map((t) => t.getAttribute("aria-label"))).toEqual(["Identify a new issue"]);
  });

  it("Meeting Notes opens the shared notes pad in a side panel, saves as meetingNotes, and Esc closes it", async () => {
    const save = vi.fn().mockResolvedValue({ ok: true, version: 4, updatedAt: "2026-11-15T00:00:00Z" } satisfies SaveOutcome);
    renderView({ save: save as unknown as SaveFn, initial: loaded(3, { meetingNotes: "Earlier note" }) });
    fireEvent.click(within(screen.getByRole("region", { name: "Agenda" })).getByRole("button", { name: /Meeting Notes/ }));
    // Not inside the agenda card: a fixed panel there was pinned to the card and showed on the left, half off-screen
    // (the owner's report, 15 Nov 2026). It is portalled out, with its title next to the close button.
    const panel = screen.getByRole("dialog", { name: "Meeting Notes" });
    expect(screen.getByRole("region", { name: "Agenda" }).contains(panel)).toBe(false);
    expect(within(panel).getByRole("heading", { name: "Meeting Notes" })).toBeTruthy();
    const field = within(panel).getByLabelText("Meeting notes") as HTMLTextAreaElement;
    expect(field.value).toBe("Earlier note");
    fireEvent.change(field, { target: { value: "Earlier note and more" } });
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect((save.mock.calls.at(-1)![2] as { meetingNotes: string }).meetingNotes).toBe("Earlier note and more");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Meeting Notes" })).toBeNull();
  });

  it('"also meeting notes is too big. TOO MUCH SPACE make friendly both phone and website" (the owner, 17 Nov 2026)', () => {
    renderView();
    fireEvent.click(within(screen.getByRole("region", { name: "Agenda" })).getByRole("button", { name: /Meeting Notes/ }));
    const panel = screen.getByRole("dialog", { name: "Meeting Notes" });
    // A 440px panel on a computer (it was half the screen), a full-width sheet on a phone; the pad fills its height.
    expect(panel.className).toContain("sm:w-[440px]");
    expect(panel.className).toContain("w-full");
    expect(panel.className).not.toContain("50vw");
    expect(panel.getAttribute("data-side-panel")).toBe("compact");
    expect(within(panel).getByLabelText("Meeting notes").className).toContain("flex-1");
  });

  it('windows open inside the DM L10 frame, with black text: "too light text, need to highlight, pls change font color to black and button to blue" (the owner, 17 Nov 2026)', () => {
    render(
      <div className="hub-l10" data-testid="frame">
        <MeetingView info={info} initial={loaded()} save={vi.fn() as unknown as SaveFn} end={vi.fn() as unknown as EndFn} viewer={viewer} roster={roster} hubMeetingUrl={HUB} pollMs={0} debounceMs={0} today="2026-11-15" />
      </div>,
    );
    // The New Issue window (the same Modal as "End the meeting before you leave?"): inside .hub-l10, so it takes the
    // tab's colours (Ask Bubbles' blue primary button, dark text), not the Hub's gold on <body>.
    fireEvent.click(screen.getByRole("button", { name: "+ New Issue" }));
    const dialog = screen.getByRole("dialog", { name: "New Issue" });
    expect(screen.getByTestId("frame").contains(dialog)).toBe(true);
  });

  it("Meeting Notes is portalled into the DM L10 frame (.hub-l10), so it keeps the tab's scoped styles", () => {
    render(
      <div className="hub-l10" data-testid="frame">
        <MeetingView info={info} initial={loaded()} save={vi.fn() as unknown as SaveFn} end={vi.fn() as unknown as EndFn} viewer={viewer} roster={roster} hubMeetingUrl={HUB} pollMs={0} debounceMs={0} today="2026-11-15" />
      </div>,
    );
    fireEvent.click(within(screen.getByRole("region", { name: "Agenda" })).getByRole("button", { name: /Meeting Notes/ }));
    const panel = screen.getByRole("dialog", { name: "Meeting Notes" });
    expect(panel.parentElement).toBe(screen.getByTestId("frame"));
    expect(screen.getByRole("region", { name: "Agenda" }).contains(panel)).toBe(false);
  });

  it("Last meeting's summary is collapsed by default and opens on the latest recap", () => {
    render(
      <MeetingView info={info} initial={loaded()} save={vi.fn() as unknown as SaveFn} end={vi.fn() as unknown as EndFn} viewer={viewer} roster={roster} hubMeetingUrl={HUB} pollMs={0} debounceMs={0} today="2026-11-15" recaps={[recap]} />,
    );
    const toggle = within(screen.getByRole("region", { name: "Last meeting's summary" })).getByRole("button", { name: /Last meeting's summary/ });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByTestId("last-meeting-summary")).toBeNull();
    fireEvent.click(toggle);
    const body = within(screen.getByTestId("last-meeting-summary"));
    expect(body.getByText("Meeting rating").nextSibling?.textContent).toBe("8.5");
    expect(body.getByText("Total time").nextSibling?.textContent).toBe("58m");
    expect(body.getByText("Front desk coverage")).toBeTruthy();
  });

  it("Last meeting's summary renders solved issues stored as { title, owner } as well as plain titles", () => {
    render(
      <MeetingView info={info} initial={loaded()} save={vi.fn() as unknown as SaveFn} end={vi.fn() as unknown as EndFn} viewer={viewer} roster={roster} hubMeetingUrl={HUB} pollMs={0} debounceMs={0} today="2026-11-15" recaps={[{ ...recap, resolved_issues: [{ title: "Door lock", owner: "Bo Lark" }, "Old style title"] }]} />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Last meeting's summary/ }));
    const body = within(screen.getByTestId("last-meeting-summary"));
    expect(body.getByText("Door lock")).toBeTruthy();
    expect(body.getByText("Old style title")).toBeTruthy();
    expect(body.getByText("Issues solved").nextSibling?.textContent).toBe("2");
  });

  it("the New Issue button saves the issue with its owner and who added it", async () => {
    const save = vi.fn().mockResolvedValue({ ok: true, version: 4, updatedAt: "2026-11-15T00:00:00Z" } satisfies SaveOutcome);
    renderView({ save: save as unknown as SaveFn, initial: loaded(3, { issues: [] }), mentionPeople: [{ id: "hub-user-1", name: "Avery Quill" }] });
    addIssue("Late shift handover", "Cy Marlow");
    expect(screen.queryByRole("dialog", { name: "New Issue" })).toBeNull();
    await waitFor(() => expect(save).toHaveBeenCalled());
    const doc = save.mock.calls.at(-1)![2] as { issues: Record<string, unknown>[] };
    expect(doc.issues.at(-1)).toMatchObject({ title: "Late shift handover", owner: "Cy Marlow", addedBy: "Avery Quill", resolved: false });
  });
});

// Segue and Conclude on the Bloom-style BCS DM L10 (the owner's request, 15 Nov 2026), as in the Hub.
describe("Bloom-style page: Segue and Conclude", () => {
  const recap = {
    id: "r1",
    meeting_key: "bcs-dm",
    session_id: "s1",
    held_at: "2026-11-10T16:00:00Z",
    rating_avg: 8.5,
    attendee_count: 2,
    duration_seconds: 3480,
    cascade: "Share the new schedule",
    attendees: [
      { name: "Avery Quill", rating: 9 },
      { name: "Bo Lark", rating: 8 },
    ],
    open_todos: [{ text: "Order towels", owner: "Avery Quill", dueDate: "2026-11-20" }],
    resolved_issues: [{ title: "Front desk coverage", owner: "Bo Lark" }],
    notes: "Talked about the holiday hours",
    todos_done: 3,
    todos_total: 4,
  };
  const view = (doc: Record<string, unknown> = {}, save: SaveFn = vi.fn() as unknown as SaveFn) =>
    render(<MeetingView info={info} initial={loaded(3, doc)} save={save} end={vi.fn() as unknown as EndFn} viewer={viewer} roster={roster} hubMeetingUrl={HUB} pollMs={0} debounceMs={0} today="2026-11-15" recaps={[recap]} />);

  // Replaces the 15 Nov tests of the icebreaker box and its save status: the team asked for both the box and the
  // round-robin to go after the first meeting (Marissa's email, 17 Nov 2026, "AI Share Tab").
  it('Segue ("AI Share Tab"): "Remove the Ice breaker question box" and "Remove the round robin checkoff attendees" (Marissa, 17 Nov 2026)', () => {
    view({ segueQuestion: "What AI tool saved you time?", attendees: [{ id: "att-avery", name: "Avery Quill", role: "Visionary", shared: true, rating: null }] });
    // The agenda still names the section; the page itself has no title or hint (see the next test).
    expect(within(screen.getByRole("region", { name: "Agenda" })).getByRole("button", { name: /Recap/, current: "step" })).toBeTruthy();
    // Last week's feedback stays.
    const feedback = screen.getByRole("region", { name: "Last week's feedback" });
    expect(within(feedback).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["9Avery Quill", "8Bo Lark"]);
    // No icebreaker box (even with a question saved in the Hub's document).
    expect(screen.queryByRole("region", { name: "This week's icebreaker question" })).toBeNull();
    expect(document.body.textContent).not.toMatch(/icebreaker/i);
    expect(document.body.textContent).not.toContain("What AI tool saved you time?");
    // No round-robin check-off: no banner, no count, no person buttons.
    expect(document.body.textContent).not.toMatch(/round-robin|check off|shared|Not yet/i);
    for (const name of ["Avery Quill", "Bo Lark", "Cy Marlow"]) expect(screen.queryByRole("button", { name: new RegExp(name) })).toBeNull();
  });

  it('Segue: "remove this in DM L10 bubbles, just keep the last weeks feedback remove ice breaker and AI Share" (the owner, 17 Nov 2026)', () => {
    // The Hub serves this meeting's segue as "AI Share" with a round-robin hint.
    render(
      <MeetingView
        info={info}
        initial={loaded(3, {})}
        save={vi.fn() as unknown as SaveFn}
        end={vi.fn() as unknown as EndFn}
        viewer={viewer}
        roster={{ ...roster, agenda: [{ key: "business-best", title: "AI Share", minutes: 5 }, { key: "scorecard", title: "Scorecard", minutes: 5 }], hints: { "business-best": "Round-robin: each person shares one AI use or tip, then you check them off." } }}
        hubMeetingUrl={HUB}
        pollMs={0}
        debounceMs={0}
        today="2026-11-17"
        recaps={[recap]}
      />,
    );
    const main = screen.getByRole("region", { name: "Last week's feedback" }).parentElement!;
    // Only last week's feedback (with the summary and the section bar above it): no "AI Share" title, no hint,
    // no icebreaker, no round-robin, no New Issue banner.
    expect(within(main).queryByRole("heading", { level: 2 })).toBeNull();
    expect(main.textContent).not.toMatch(/AI Share|Round-robin|each person shares|icebreaker|shared|Not yet/i);
    expect(screen.queryByTestId("new-issue-bar")).toBeNull();
    expect(screen.getByRole("region", { name: "Last week's feedback" })).toBeTruthy();
    // Every other page keeps its title.
    fireEvent.click(within(screen.getByRole("region", { name: "Agenda" })).getByRole("button", { name: /Scorecard/ }));
    expect(screen.getByRole("heading", { level: 2, name: "Scorecard" })).toBeTruthy();
  });

  it("Conclude before the meeting starts shows the last meeting's summary; during the meeting the existing steps", () => {
    const { unmount } = view();
    fireEvent.click(within(screen.getByRole("region", { name: "Agenda" })).getByRole("button", { name: /Conclude/ }));
    const summary = within(screen.getByTestId("last-meeting-conclusion"));
    expect(summary.getAllByRole("definition").map((d) => d.textContent)).toEqual(["8.5", "75%", "1", "58m"]);
    expect(summary.getByRole("group", { name: "Issues solved by owner" }).textContent).toBe("BLBo LarkFront desk coverage");
    expect(summary.getByRole("group", { name: "To-dos by owner" }).textContent).toBe("AQAvery QuillOrder towels11-20-2026");
    expect(summary.getByText("Talked about the holiday hours")).toBeTruthy();
    unmount();
    view({ timer: { started: true, running: true, startedAt: Date.now(), leader: "hub-user-1", leaderLabel: "x", sessionId: "s2" } });
    fireEvent.click(within(screen.getByRole("region", { name: "Agenda" })).getByRole("button", { name: /Conclude/ }));
    expect(screen.queryByTestId("last-meeting-conclusion")).toBeNull();
    expect(screen.getByLabelText("Cascading message")).toBeTruthy();
  });
});

// QA, 15 Nov 2026: Rock Review edits a rock in a panel on the right (a goal drawer), as in the Hub, not inline.
describe("Rock Review: a rock opens in a side panel", () => {
  const rocks = [
    { id: "k1", title: "Open two new rooms", owner: "Avery Quill", status: "on-track", milestones: [{ id: "m1", text: "Sign the lease", done: false }] },
    { id: "k2", title: "Hire a trainer", owner: "Cy Marlow", status: "on-track", milestones: [] },
  ];
  const start = () => {
    const save = vi.fn().mockResolvedValue({ ok: true, version: 4, updatedAt: "2026-11-13T00:00:00Z" } satisfies SaveOutcome);
    const { container } = renderView({ save: save as unknown as SaveFn, initial: loaded(3, { attendees: [], rocks }) });
    fireEvent.click(within(screen.getByRole("region", { name: "Agenda" })).getByRole("button", { name: /Rock Review/ }));
    return { save, container };
  };
  const panel = () => screen.getByRole("dialog", { name: "Edit rock" });
  const row = (title: string) => screen.getByRole("button", { name: `Edit ${title}` });

  it("clicking a rock opens the panel with its fields, and the list stays", () => {
    const { container } = start();
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(row("Open two new rooms"));
    const p = within(panel());
    expect((p.getByLabelText("Rock title") as HTMLInputElement).value).toBe("Open two new rooms");
    expect((p.getByLabelText("Owner of Open two new rooms") as HTMLSelectElement).value).toBe("Avery Quill");
    expect(p.getByLabelText("Due date of Open two new rooms")).toBeTruthy();
    expect((p.getByLabelText("Status of Open two new rooms") as HTMLSelectElement).value).toBe("on-track");
    expect(p.getByRole("checkbox", { name: "Milestone done: Sign the lease" })).toBeTruthy();
    expect(p.getByLabelText("Add milestone")).toBeTruthy();
    expect(p.getByLabelText("Notes for Open two new rooms")).toBeTruthy();
    expect(row("Hire a trainer").getAttribute("aria-expanded")).toBe("false");
    // Rendered in place, not portalled out, so in the app it sits inside the DM L10 frame's styles (.hub-l10), where
    // the floating buttons move clear of it (globals.css, [data-side-panel]).
    expect(container.contains(panel())).toBe(true);
    expect(panel().hasAttribute("data-side-panel")).toBe(true);
  });

  it("ticking a milestone saves through the same path", async () => {
    const { save } = start();
    fireEvent.click(row("Open two new rooms"));
    fireEvent.click(within(panel()).getByRole("checkbox", { name: "Milestone done: Sign the lease" }));
    await waitFor(() => expect(save).toHaveBeenCalled());
    const doc = save.mock.calls.at(-1)![2] as { rocks: { id: string; milestones: { done: boolean }[] }[] };
    expect(doc.rocks.find((r) => r.id === "k1")!.milestones[0].done).toBe(true);
    // It autosaves (no Save button); the footer repeats the meeting's save status quietly, as in Bloom's goal drawer.
    expect(within(panel()).queryByRole("button", { name: /^Save/ })).toBeNull();
    await waitFor(() => expect(within(panel()).getByTestId("rock-panel-save-status").textContent).toBe("All changes saved"));
  });

  it("closes with the close button and with Esc", () => {
    start();
    fireEvent.click(row("Open two new rooms"));
    fireEvent.click(screen.getByRole("button", { name: "Close rock editor" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(row("Open two new rooms"));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("only one rock is open at a time", () => {
    start();
    fireEvent.click(row("Open two new rooms"));
    fireEvent.click(row("Hire a trainer"));
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect((within(panel()).getByLabelText("Rock title") as HTMLInputElement).value).toBe("Hire a trainer");
  });
});

// QA, 15 Nov 2026: "the header on askbubbles.vercel.app/meetings/bcs-dm says "Tuesdays · 90 min", but the agenda is
// 70 min." The cadence line shows the total of the agenda the page runs (Ask Sunny #1033's cadenceLabel).
describe("the cadence line shows the agenda's total (cadenceLabel)", () => {
  const bloomAgenda = [
    { key: "business-best", title: "Share", minutes: 5 },
    { key: "scorecard", title: "Metrics", minutes: 5 },
    { key: "rocks", title: "Rocks", minutes: 5 },
    { key: "todos", title: "To-dos", minutes: 5 },
    { key: "ids", title: "Issues", minutes: 45 },
    { key: "conclude", title: "Wrap-up", minutes: 5 },
  ] as Roster["agenda"];

  it("reads 'Tuesdays · 70 min', not the stored 90 min, when the Hub's agenda totals 70", () => {
    renderView({ roster: { ...roster, agenda: bloomAgenda } });
    expect(document.body.textContent).toContain("BCS District Managers · Tuesdays · 70 min");
    expect(document.body.textContent).not.toContain("Tuesdays · 90 min");
  });

  it("only for the meetings listed, and adds the total when the cadence has no minutes", async () => {
    const { cadenceLabel } = await import("@/features/l10/lib/config");
    expect(cadenceLabel("bcs-dm", "Tuesdays · 90 min", bloomAgenda)).toBe("Tuesdays · 70 min");
    expect(cadenceLabel("bcs-dm", "Tuesdays", bloomAgenda)).toBe("Tuesdays · 70 min");
    expect(cadenceLabel("leadership", "Mondays · 90 min", bloomAgenda)).toBe("Mondays · 90 min");
  });
});

// The scorecard on the Bloom-style BCS DM L10 (the owner's request, 15 Nov 2026), as in the Hub.
describe("Bloom-style page: Scorecard", () => {
  it("has Who, Metric, Goal and the weeks newest first by range, this week shaded, rows by owner, cells tinted", () => {
    const row = (id: string, metric: string, owner: string, weeks: (number | null)[]) => ({ id, metric, owner, goal: "≥ 5", goalValue: 5, higherIsBetter: true, format: "number", weeks });
    render(
      <MeetingView
        info={info}
        initial={loaded(3, { weekEndings: ["11/01/2026", "11/08/2026", "11/15/2026"], scorecard: [row("s1", "Sales calls", "Avery Quill", [4, 6, null]), row("s2", "Reviews", "Bo Lark", [7, 2, 5]), row("s3", "Visits", "Avery Quill", [5, 5, 9])] })}
        save={vi.fn() as unknown as SaveFn}
        end={vi.fn() as unknown as EndFn}
        viewer={viewer}
        roster={roster}
        hubMeetingUrl={HUB}
        pollMs={0}
        debounceMs={0}
        today="2026-11-12"
      />,
    );
    fireEvent.click(within(screen.getByRole("region", { name: "Agenda" })).getByRole("button", { name: /Scorecard/ }));
    const table = within(screen.getByTestId("bloom-scorecard"));
    const heads = table.getAllByRole("columnheader");
    expect(heads.map((h) => h.textContent)).toEqual(["Who", "Metric", "Goal", "9 Nov / 15 Nov", "2 Nov / 8 Nov", "26 Oct / 1 Nov"]);
    expect(heads.filter((h) => h.dataset.current).map((h) => h.textContent)).toEqual(["9 Nov / 15 Nov"]);
    expect(table.getAllByRole("rowgroup").slice(1).map((g) => g.getAttribute("aria-label"))).toEqual(["Avery Quill's metrics", "Bo Lark's metrics"]);
    expect(table.getByRole("button", { name: "Sales calls 9 Nov / 15 Nov: —" }).className).toContain("border-dashed");
    expect(table.getByRole("button", { name: "Sales calls 2 Nov / 8 Nov: 6" }).className).toContain("bg-[#e1f1e4]");
    expect(table.getByRole("button", { name: "Sales calls 26 Oct / 1 Nov: 4" }).className).toContain("bg-[#fbe4e4]");
  });
});

// Rocks and To-dos on the Bloom-style BCS DM L10 (the owner's request, 15 Nov 2026), as in the Hub.
describe("Bloom-style page: Rocks and To-dos", () => {
  const doc = {
    rocks: [
      {
        id: "k1",
        title: "Open two rooms",
        owner: "Avery Quill",
        status: "on-track",
        milestones: [
          { id: "m1", text: "Sign the lease", done: true },
          { id: "m2", text: "Hire staff", done: false, dueDate: "2026-11-01" },
          { id: "m3", text: "Open", done: false, dueDate: "2026-12-20" },
        ],
      },
    ],
    todos: [
      { id: "t1", text: "Order towels", owner: "Avery Quill", done: false, due: "Next wk", dueDate: "2026-11-20" },
      { id: "t2", text: "Call the landlord", owner: "Bo Lark", done: true, due: "Next wk" },
    ],
  };
  const view = () =>
    render(<MeetingView info={info} initial={loaded(3, doc)} save={vi.fn() as unknown as SaveFn} end={vi.fn() as unknown as EndFn} viewer={viewer} roster={roster} hubMeetingUrl={HUB} pollMs={0} debounceMs={0} today="2026-11-15" />);

  it("Rocks: All rocks tab, owner header with initials, milestone bar, chevron, Expand milestones and Owner: A–Z", () => {
    view();
    fireEvent.click(within(screen.getByRole("region", { name: "Agenda" })).getByRole("button", { name: /Rock Review/ }));
    expect(screen.getByRole("tab", { name: "All rocks (1)" })).toBeTruthy();
    const avery = within(screen.getByRole("region", { name: "Avery Quill's Rocks" }));
    expect(avery.getByTitle("Avery Quill").textContent).toBe("AQ");
    const bar = avery.getByRole("img", { name: "Milestones: 1 done, 1 overdue, 1 to do" });
    expect([...bar.children].map((c) => (c as HTMLElement).dataset.state)).toEqual(["done", "overdue", "open"]);
    fireEvent.click(avery.getByRole("button", { name: "Show milestones of Open two rooms" }));
    expect(within(screen.getByRole("list", { name: "Milestones of Open two rooms" })).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["✓Sign the lease", "Hire staff11-01-2026", "Open12-20-2026"]);
    expect(screen.getByRole("button", { name: "Expand milestones" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Owner: A–Z" })).toBeTruthy();
  });

  it('Rocks: "Remove the names that do not have rocks, only show individuals with rocks assigned" (Marissa, 17 Nov 2026)', () => {
    view();
    fireEvent.click(within(screen.getByRole("region", { name: "Agenda" })).getByRole("button", { name: /Rock Review/ }));
    // Only Avery has a rock: no Company, Bo or Cy sections (they showed "No rocks for … yet").
    expect(screen.getAllByRole("region", { name: /Rocks$/ }).map((r) => r.getAttribute("aria-label"))).toEqual(["Avery Quill's Rocks"]);
    expect(document.body.textContent).not.toMatch(/No rocks for|No company rocks/);
    // A rock added for Bo brings his section in.
    fireEvent.change(screen.getByLabelText("New rock title"), { target: { value: "Train the new leads" } });
    fireEvent.change(screen.getByLabelText("New rock owner"), { target: { value: "Bo Lark" } });
    fireEvent.click(screen.getByRole("button", { name: "Add rock" }));
    expect(screen.getAllByRole("region", { name: /Rocks$/ }).map((r) => r.getAttribute("aria-label"))).toEqual(["Avery Quill's Rocks", "Bo Lark's Rocks"]);
  });

  it('Rocks: "Can you make it so you can mark off a milestone when you expand the rock not just when you click into it?" (Marissa, 17 Nov 2026)', async () => {
    const save = vi.fn().mockResolvedValue({ ok: true, version: 4, updatedAt: "2026-11-17T00:00:00Z" } satisfies SaveOutcome);
    render(<MeetingView info={info} initial={loaded(3, doc)} save={save as unknown as SaveFn} end={vi.fn() as unknown as EndFn} viewer={viewer} roster={roster} hubMeetingUrl={HUB} pollMs={0} debounceMs={0} today="2026-11-15" />);
    fireEvent.click(within(screen.getByRole("region", { name: "Agenda" })).getByRole("button", { name: /Rock Review/ }));
    fireEvent.click(screen.getByRole("button", { name: "Show milestones of Open two rooms" }));
    const list = within(screen.getByRole("list", { name: "Milestones of Open two rooms" }));
    const hire = list.getByRole("checkbox", { name: "Milestone done: Hire staff" });
    expect(hire.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(hire);
    // Checked right in the list, without opening the rock's panel, and saved.
    expect(screen.queryByTestId("rock-panel")).toBeNull();
    expect(list.getByRole("checkbox", { name: "Milestone done: Hire staff" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("img", { name: "Milestones: 2 done, 0 overdue, 1 to do" })).toBeTruthy();
    await waitFor(() => expect(save).toHaveBeenCalled());
    const savedRock = (save.mock.calls.at(-1)![2] as { rocks: { milestones: { id: string; done: boolean }[] }[] }).rocks[0];
    expect(savedRock.milestones.map((m) => m.done)).toEqual([true, true, false]);
    // And unchecked the same way.
    fireEvent.click(list.getByRole("checkbox", { name: "Milestone done: Sign the lease" }));
    expect(list.getByRole("checkbox", { name: "Milestone done: Sign the lease" }).getAttribute("aria-checked")).toBe("false");
  });

  it("Scorecard: Full width hides the agenda column on that page only, and Collapse brings it back (the owner, 17 Nov 2026)", () => {
    window.localStorage.clear();
    view();
    const agendaButton = (n: RegExp) => within(screen.getByRole("region", { name: "Agenda" })).getByRole("button", { name: n });
    fireEvent.click(agendaButton(/Scorecard/));
    fireEvent.click(screen.getByRole("button", { name: "⤢ Full width" }));
    expect(screen.queryByRole("region", { name: "Agenda" })).toBeNull();
    // The section bar still moves between pages; the agenda is back on the next page.
    fireEvent.click(screen.getByRole("button", { name: /Rock Review →/ }));
    expect(screen.getByRole("region", { name: "Agenda" })).toBeTruthy();
    fireEvent.click(agendaButton(/Scorecard/));
    expect(screen.queryByRole("region", { name: "Agenda" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "⤡ Collapse" }));
    expect(screen.getByRole("region", { name: "Agenda" })).toBeTruthy();
    window.localStorage.clear();
  });

  it('Rocks: "for rocks in DM L10 i think this is too big, takes too much space … make it friendly both phone and website" (the owner, 17 Nov 2026)', () => {
    view();
    fireEvent.click(within(screen.getByRole("region", { name: "Agenda" })).getByRole("button", { name: /Rock Review/ }));
    fireEvent.click(screen.getByRole("button", { name: "Edit Open two rooms" }));
    const panel = screen.getByTestId("rock-panel");
    expect(panel.className).toContain("sm:w-[440px]");
    expect(panel.className).not.toContain("50vw");
    expect(panel.getAttribute("data-side-panel")).toBe("compact");
    // Each milestone: the box, the text and ✕ on one line; its due date on the next (a two-column grid row).
    const row = within(panel).getByLabelText("Milestone done: Hire staff").closest("li")!;
    expect(row.className).toContain("grid");
    expect(within(row).getByLabelText("Milestone due date: Hire staff").parentElement!.className).toContain("col-start-2");
  });

  it("To-dos: % Completed, round checks, initials and MM-DD-YYYY due dates", () => {
    view();
    // Ask Bubbles: this page runs the default agenda's "To-Do List" title (the sibling's DM agenda says "To-do List").
    fireEvent.click(within(screen.getByRole("region", { name: "Agenda" })).getByRole("button", { name: /To-Do List/ }));
    expect(screen.getByTestId("todos-completed").textContent).toBe("50% Completed");
    const rows = within(screen.getByRole("list", { name: "To-dos" })).getAllByRole("listitem");
    const row = within(rows.find((r) => r.textContent?.includes("Order towels"))!);
    expect(row.getByRole("checkbox", { name: "Done: Order towels" }).getAttribute("aria-checked")).toBe("false");
    expect(row.getByTitle("Avery Quill").textContent).toBe("AQAvery Quill");
    expect(row.getByTestId("todo-due").textContent).toBe("11-20-2026");
    expect(within(rows.find((r) => r.textContent?.includes("Call the landlord"))!).getByRole("checkbox").getAttribute("aria-checked")).toBe("true");
  });
});

// IDS on the Bloom-style BCS DM L10 (the owner's request, 15 Nov 2026), as in the Hub.
describe("Bloom-style page: IDS", () => {
  it("\"Right now when you select an issue it just highlights the circle next to it in red, it does not number them. It also doesn't keep them in the order that you selected them. Can they actually number them 1,2,3 and keep them in the order that you choose them?\" (Marissa, 17 Nov 2026)", async () => {
    const save = vi.fn().mockResolvedValue({ ok: true, version: 4, updatedAt: "2026-11-17T00:00:00Z" } satisfies SaveOutcome);
    renderView({
      save: save as unknown as SaveFn,
      initial: loaded(3, {
        issues: ["Alpha", "Bravo", "Charlie", "Delta"].map((t, n) => ({ id: `i${n + 1}`, title: t, notes: "", resolved: false })),
      }),
    });
    fireEvent.click(screen.getByRole("button", { name: /\d · IDS/ }));
    const rows = () => within(screen.getByRole("list", { name: "Open issues" })).getAllByRole("listitem");
    const shown = () => rows().map((li) => `${li.querySelector("[data-testid=priority-number]")?.textContent ?? ""}${li.querySelector("[aria-expanded] .font-semibold")?.textContent}`);
    // Picked in the order Charlie, Alpha, Delta.
    fireEvent.click(screen.getByRole("button", { name: "Priority: Charlie" }));
    fireEvent.click(screen.getByRole("button", { name: "Priority: Alpha" }));
    fireEvent.click(screen.getByRole("button", { name: "Priority: Delta" }));
    expect(shown()).toEqual(["1Charlie", "2Alpha", "3Delta", "Bravo"]);
    expect(screen.getByRole("button", { name: "Priority 2: Alpha" }).getAttribute("aria-pressed")).toBe("true");
    // Clearing #1 moves the others up, in the same order; a new pick goes last.
    fireEvent.click(screen.getByRole("button", { name: "Priority 1: Charlie" }));
    expect(shown()).toEqual(["1Alpha", "2Delta", "Bravo", "Charlie"]);
    fireEvent.click(screen.getByRole("button", { name: "Priority: Charlie" }));
    expect(shown()).toEqual(["1Alpha", "2Delta", "3Charlie", "Bravo"]);
    // Saved for everyone, with the Hub's "!" mark kept (priority: true) and the order picked.
    await waitFor(() => expect(save).toHaveBeenCalled());
    const issues = (save.mock.calls.at(-1)![2] as { issues: { title: string; priority?: boolean; priorityOrder?: number }[] }).issues;
    const picked = issues.filter((i) => i.priority).sort((a, b) => a.priorityOrder! - b.priorityOrder!);
    expect(picked.map((i) => i.title)).toEqual(["Alpha", "Delta", "Charlie"]);
    expect(issues.find((i) => i.title === "Bravo")).not.toHaveProperty("priority");
  });

  it("rows have a ! circle, the owner's initials, Solve and the term button; ! issues first; Oldest / Newest", async () => {
    const save = vi.fn().mockResolvedValue({ ok: true, version: 4, updatedAt: "2026-11-15T00:00:00Z" } satisfies SaveOutcome);
    renderView({
      save: save as unknown as SaveFn,
      initial: loaded(3, {
        issues: [
          { id: "i1", title: "First issue", notes: "", resolved: false, owner: "Bo Lark" },
          { id: "i2", title: "Second issue", notes: "", resolved: false },
          { id: "i3", title: "Third issue", notes: "", resolved: false, priority: true, owner: "Cy Marlow" },
        ],
      }),
    });
    fireEvent.click(screen.getByRole("button", { name: /\d · IDS/ }));
    const titles = () => within(screen.getByRole("list", { name: "Open issues" })).getAllByRole("listitem").map((li) => li.querySelector("[aria-expanded] .font-semibold")?.textContent);
    expect(titles()).toEqual(["Third issue", "First issue", "Second issue"]);
    const first = within(within(screen.getByRole("list", { name: "Open issues" })).getAllByRole("listitem")[1]);
    expect(first.getByRole("button", { name: "Priority: First issue" }).getAttribute("aria-pressed")).toBe("false");
    expect(first.getByTitle("Bo Lark").textContent).toBe("BLOwner: Bo Lark");
    expect(first.getByRole("button", { name: "Solve First issue" })).toBeTruthy();
    expect(first.getByRole("button", { name: "Move to long-term: First issue" })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Sort issues"), { target: { value: "newest" } });
    expect(titles()).toEqual(["Third issue", "Second issue", "First issue"]);
    fireEvent.click(screen.getByRole("button", { name: "Priority: Second issue" }));
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect((save.mock.calls.at(-1)![2] as { issues: { id: string; priority?: boolean }[] }).issues.find((i) => i.id === "i2")?.priority).toBe(true);
  });
});

// The owner's follow-ups, 17 Nov 2026 (after the first merge).
describe("BCS DM L10: Recap, to-do dates and history, leading the meeting", () => {
  it('replace AI SHare with "Recap" (the owner): the agenda and the section buttons say Recap', () => {
    renderView({ roster: { ...roster, agenda: [{ key: "business-best", title: "AI Share", minutes: 5 }, { key: "scorecard", title: "Metrics", minutes: 5 }] } });
    const items = within(screen.getByRole("region", { name: "Agenda" })).getAllByRole("listitem").map((li) => li.textContent);
    expect(items).toEqual(["1 · Recap5m", "2 · Metrics5m"]);
    expect(document.body.textContent).not.toContain("AI Share");
  });

  it('"to do, can we set a date" (the owner): a due date when adding, and in the to-do\'s details', async () => {
    const save = vi.fn().mockResolvedValue({ ok: true, version: 4, updatedAt: "2026-11-17T00:00:00Z" } satisfies SaveOutcome);
    renderView({ save: save as unknown as SaveFn, initial: loaded(3, { todos: [] }) });
    fireEvent.click(within(screen.getByRole("region", { name: "Agenda" })).getByRole("button", { name: /To-Do List/ }));
    fireEvent.change(screen.getByLabelText("New to-do"), { target: { value: "Order towels" } });
    fireEvent.change(screen.getByLabelText("To-do due date"), { target: { value: "2026-11-24" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(screen.getByTestId("todo-due").textContent).toBe("11-24-2026");
    fireEvent.click(screen.getByRole("button", { name: "Show details: Order towels" }));
    fireEvent.change(screen.getByLabelText("Due date: Order towels"), { target: { value: "2026-12-01" } });
    expect(screen.getByTestId("todo-due").textContent).toBe("12-01-2026");
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect((save.mock.calls.at(-1)![2] as { todos: { dueDate?: string }[] }).todos[0].dueDate).toBe("2026-12-01");
  });

  it('"to do - archive or delete and have a tab for history" (the owner): Archive, Archive done, History with Restore and Delete', async () => {
    const save = vi.fn().mockResolvedValue({ ok: true, version: 4, updatedAt: "2026-11-17T00:00:00Z" } satisfies SaveOutcome);
    renderView({
      save: save as unknown as SaveFn,
      initial: loaded(3, {
        todos: [
          { id: "t1", text: "Call the landlord", owner: "Bo Lark", done: true, due: "Next wk" },
          { id: "t2", text: "Order towels", owner: "Avery Quill", done: false, due: "Next wk" },
        ],
      }),
    });
    fireEvent.click(within(screen.getByRole("region", { name: "Agenda" })).getByRole("button", { name: /To-Do List/ }));
    fireEvent.click(screen.getByRole("button", { name: "Archive done (1)" }));
    expect(screen.getByRole("tab", { name: "To-dos (1)" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Show details: Order towels" }));
    fireEvent.click(screen.getByRole("button", { name: "Archive to-do Order towels" }));
    fireEvent.click(screen.getByRole("tab", { name: "History (2)" }));
    const list = within(screen.getByRole("list", { name: "To-do history" }));
    expect(list.getAllByRole("listitem").map((li) => li.textContent)).toEqual([expect.stringContaining("Order towels"), expect.stringContaining("Call the landlord")]);
    fireEvent.click(list.getByRole("button", { name: "Restore Order towels" }));
    fireEvent.click(list.getByRole("button", { name: "Delete for good Call the landlord" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, delete Call the landlord" }));
    expect(screen.getByRole("tab", { name: "History (0)" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "To-dos (1)" })).toBeTruthy();
    await waitFor(() => expect(save).toHaveBeenCalled());
    const doc = save.mock.calls.at(-1)![2] as { todos: { id: string }[]; todoHistory: unknown[] };
    expect(doc.todos.map((t) => t.id)).toEqual(["t2"]);
    expect(doc.todoHistory).toEqual([]);
  });

  it("starting a new meeting keeps the done to-dos in History instead of dropping them", () => {
    renderView({ initial: loaded(3, { todos: [{ id: "t1", text: "Call the landlord", owner: "Bo Lark", done: true, due: "Next wk" }] }) });
    fireEvent.click(screen.getByRole("button", { name: "Start meeting" }));
    fireEvent.click(within(screen.getByRole("region", { name: "Agenda" })).getByRole("button", { name: /To-Do List/ }));
    expect(screen.getByRole("tab", { name: "To-dos (0)" })).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "History (1)" }));
    expect(within(screen.getByRole("list", { name: "To-do history" })).getByText("Call the landlord")).toBeTruthy();
  });

  it('"where is option to start this and end or pause meetings" (the owner): Take the lead gives Pause / Reset; End meeting goes to the last page; the leader by name', () => {
    renderView({ initial: loaded(3, { timer: { started: true, running: true, startedAt: Date.now(), leader: "someone-else", leaderLabel: "marissa.lempka@example.test", sessionId: "s1" } }) });
    expect(screen.getByText("Marissa Lempka is leading")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Pause the meeting clock" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Take the lead" }));
    expect(screen.getByText("You're leading")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Pause the meeting clock" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "End meeting" }));
    expect(screen.getByRole("heading", { level: 2, name: "Conclude" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "End meeting" })).toBeNull();
  });
});

// The DM L10 run-through (17 Nov 2026), in its words: "Conclude: Make sure every meeting attendee can submit their own
// meeting rating."
describe("Conclude: every meeting attendee can submit their own meeting rating", () => {
  const timer = { started: true, running: true, startedAt: Date.now(), leader: "hub-user-2", leaderLabel: "Bo", sessionId: "s9" };
  const attendees = [
    { id: "att-avery", name: "Avery Quill", role: "Visionary", shared: true, rating: null },
    { id: "att-bo", name: "Bo Lark", role: "Integrator", shared: true, rating: 8 },
    { id: "att-cy", name: "Cy Marlow", role: "", shared: true, rating: null },
  ];
  const lastSaved = (save: ReturnType<typeof vi.fn>) => (save.mock.calls.at(-1)![2] as { attendees: { name: string; rating: number | null }[] }).attendees;

  it("an attendee on the list sees their own row first, marked (you), and saves their own rating", async () => {
    const save = vi.fn().mockResolvedValue({ ok: true, version: 4, updatedAt: "2026-11-17T00:00:00Z" } satisfies SaveOutcome);
    renderView({ save: save as unknown as SaveFn, mentionPeople: [{ id: "hub-user-1", name: "Avery Quill" }, { id: "hub-user-2", name: "Bo Lark" }], initial: loaded(3, { attendees, timer }) });
    fireEvent.click(within(screen.getByRole("region", { name: "Agenda" })).getByRole("button", { name: /Conclude/ }));
    const groups = within(screen.getByRole("region", { name: "Ratings" })).getAllByRole("group");
    expect(groups[0].getAttribute("aria-label")).toBe("Rating for Avery Quill");
    expect(screen.getByText("(you)")).toBeTruthy();
    expect(screen.getByTestId("ratings-waiting").textContent).toBe("Not rated yet: Avery Quill, Cy Marlow");
    fireEvent.click(screen.getByRole("button", { name: "Avery Quill: 9" }));
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(lastSaved(save)).toEqual(expect.arrayContaining([expect.objectContaining({ name: "Avery Quill", rating: 9 }), expect.objectContaining({ name: "Bo Lark", rating: 8 })]));
    expect(screen.getByTestId("ratings-waiting").textContent).toBe("Not rated yet: Cy Marlow");
  });

  it("someone in the meeting who is not on the attendee list still gets a row and can rate", async () => {
    const save = vi.fn().mockResolvedValue({ ok: true, version: 4, updatedAt: "2026-11-17T00:00:00Z" } satisfies SaveOutcome);
    renderView({ save: save as unknown as SaveFn, mentionPeople: [{ id: "hub-user-1", name: "Dana Fenn" }, { id: "hub-user-2", name: "Bo Lark" }], initial: loaded(3, { attendees, timer }) });
    fireEvent.click(within(screen.getByRole("region", { name: "Agenda" })).getByRole("button", { name: /Conclude/ }));
    expect(within(screen.getByRole("region", { name: "Ratings" })).getAllByRole("group")[0].getAttribute("aria-label")).toBe("Rating for Dana Fenn");
    fireEvent.click(screen.getByRole("button", { name: "Dana Fenn: 10" }));
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(lastSaved(save)).toEqual(expect.arrayContaining([expect.objectContaining({ name: "Dana Fenn", rating: 10 }), expect.objectContaining({ name: "Bo Lark", rating: 8 })]));
    expect(screen.getByRole("button", { name: "Dana Fenn: 10" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByTestId("rating-average").textContent).toBe("9.0");
  });
});

// 17 Nov 2026: "Let's also proceed with building out GM L10 in Bubbles ... We don't use rocks at the GM/SD level, so the
// agenda for both should be: 1. Segue 2. Scorecard 3. To-dos 4. IDS 5. Conclude". Laid out like the DM L10 (Bloom).
describe("the BCS GM L10", () => {
  const gm: MeetingInfo = { key: "bcs-gm", name: "BCS GM L10", team: "BCS General Managers", cadence: "Wednesdays · 90 min", description: "" };
  it("runs Segue, Scorecard, To-dos, IDS, Conclude, Bloom-style, without Rocks or the Reference views", () => {
    render(<MeetingView info={gm} initial={loaded(3, { issues: [{ id: "i1", title: "Short on staff", notes: "", resolved: false }] })} save={vi.fn() as unknown as SaveFn} end={vi.fn() as unknown as EndFn} viewer={viewer} roster={roster} hubMeetingUrl={HUB} pollMs={0} debounceMs={0} today="2026-11-17" dateLabel="Tue, Nov 17" />);
    const items = within(screen.getByRole("region", { name: "Agenda" })).getAllByRole("listitem").map((li) => li.textContent);
    expect(items).toEqual(["1 · Segue5m", "2 · Scorecard5m", "3 · To-dos5m", "4 · IDS60m", "5 · Conclude5m"]);
    expect(document.body.textContent).toContain("Wednesdays · 80 min");
    expect(screen.queryByRole("button", { name: "Business Plan" })).toBeNull();
    expect(screen.getByRole("button", { name: /New Issue/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /4 · IDS/ }));
    fireEvent.click(screen.getByRole("button", { name: "Short on staff", expanded: false }));
    const detail = within(screen.getByRole("region", { name: "Issue detail" }));
    expect(detail.getByRole("button", { name: "To-Do" })).toBeTruthy();
    expect(detail.queryByRole("button", { name: "Rock" })).toBeNull();
    expect(detail.queryByRole("button", { name: "Headline" })).toBeNull();
  });
});

// The DM L10 facilitator, 23 Nov 2026, in their words:
//  - "can you remove the timer setting on the L10 meetings? Currently, it moves us to the next section after a certain
//    timeframe, even when we aren't ready yet."
//  - the "Someone else changed this while you were editing" banner ("issues › GB for DM and Office use › resolvedAt")
//    "throughout our meeting"
//  - "i also cannot add IDS topics anymore to the DM l10 meeting."
describe("DM L10 report, 23 Nov 2026 (reported in the sibling app by the DM L10 facilitator; ported)", () => {
  it('"it moves us to the next section after a certain timeframe, even when we aren\'t ready yet": the meeting stays on its section when the planned time is over', async () => {
    vi.useFakeTimers();
    renderView();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Start meeting" }));
    });
    const before = screen.getByTestId("section-position").textContent;
    // 12 minutes: past every planned time on the agenda (the first section is planned for 5).
    await act(async () => {
      await vi.advanceTimersByTimeAsync(12 * 60 * 1000);
    });
    expect(screen.getByTestId("section-position").textContent).toBe(before);
    expect(screen.queryByText(/ran out of time/)).toBeNull();
  });

  const solvedMine = { id: "i1", title: "GB for DM and Office use", notes: "", resolved: false };
  const stale = (latestDoc: Record<string, unknown>) => ({ ok: false as const, kind: "stale" as const, latest: loaded(7, latestDoc) });

  it('"issues › GB for DM and Office use › resolvedAt": both of us solving the issue shows no banner and saves', async () => {
    const save = vi.fn<() => Promise<SaveOutcome>>().mockResolvedValueOnce(stale({ issues: [{ ...solvedMine, resolved: true, resolvedSession: "s1", resolvedAt: "2026-11-23T08:10:09.000Z" }] }));
    renderView({ save: save as unknown as SaveFn, initial: loaded(3, { issues: [solvedMine] }) });
    fireEvent.click(screen.getByRole("button", { name: /\d · IDS/ }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Solve GB for DM and Office use" }));
    });
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByTestId("save-status").textContent).toBe("All changes saved"));
    expect(screen.queryByText(/Someone else changed this while you were editing/)).toBeNull();
  });

  describe('"i also cannot add IDS topics anymore to the DM l10 meeting": two people changing the same thing never pauses the page', () => {
    it("a real clash (we both retitled an issue) shows no banner, the page stays usable, a new topic is added and saved with the latest title", async () => {
      const save = vi
        .fn<() => Promise<SaveOutcome>>()
        .mockResolvedValueOnce(stale({ issues: [{ ...solvedMine, title: "Their title" }] }))
        .mockResolvedValue({ ok: true, version: 8, updatedAt: "t" });
      renderView({ save: save as unknown as SaveFn, initial: loaded(3, { issues: [solvedMine] }) });
      fireEvent.click(screen.getByRole("button", { name: /\d · IDS/ }));
      fireEvent.click(screen.getByRole("button", { name: /GB for DM and Office use/, expanded: false }));
      await act(async () => {
        fireEvent.change(screen.getByLabelText("Issue title"), { target: { value: "My title" } });
      });
      await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
      expect(screen.queryByText(/Someone else changed this while you were editing/)).toBeNull();
      expect(document.querySelector("[inert]")).toBeNull();
      // Add topics both ways: the Identify field on the IDS page and the "+ New Issue" window.
      await act(async () => {
        fireEvent.change(screen.getByLabelText("Identify a new issue"), { target: { value: "Topic one" } });
        fireEvent.click(screen.getByRole("button", { name: "Add issue" }));
      });
      fireEvent.click(screen.getByRole("button", { name: "+ New Issue" }));
      await act(async () => {
        fireEvent.change(within(screen.getByRole("form", { name: "New Issue" })).getByRole("textbox", { name: "New Issue" }), { target: { value: "Topic two" } });
        fireEvent.click(screen.getByRole("button", { name: "Add to IDS" }));
      });
      await waitFor(() => expect(screen.getByTestId("save-status").textContent).toBe("All changes saved"));
      const doc = (save.mock.calls.at(-1) as unknown as [string, number, unknown])[2] as { issues: { title: string }[] };
      expect(doc.issues.map((i) => i.title)).toEqual(["My title", "Topic one", "Topic two"]);
    });
  });
});

// The 23 Nov 2026 audit of every meeting tab: a signed-in person who is not on the meeting's people list (not a member, or
// the list did not load) had no "(you)" row at Conclude, so no way to give their own rating.
describe("Conclude: a signed-in person not on the meeting's people list can still rate", () => {
  const timer = { started: true, running: true, startedAt: Date.now(), leader: "hub-user-2", leaderLabel: "Bo", sessionId: "s9" };
  const attendees = [
    { id: "att-avery", name: "Avery Quill", role: "Visionary", shared: true, rating: null },
    { id: "att-bo", name: "Bo Lark", role: "Integrator", shared: true, rating: 8 },
  ];
  const openConclude = () => fireEvent.click(within(screen.getByRole("region", { name: "Agenda" })).getByRole("button", { name: /Conclude/ }));
  const saved = (save: ReturnType<typeof vi.fn>) => (save.mock.calls.at(-1)![2] as { attendees: { name: string; rating: number | null }[] }).attendees;

  it("an attendee whose first name is their sign-in name is them: their row is marked (you), no second row", async () => {
    const save = vi.fn().mockResolvedValue({ ok: true, version: 4, updatedAt: "t" } satisfies SaveOutcome);
    // The viewer signs in as "Avery" and the people list is empty (it did not load).
    renderView({ save: save as unknown as SaveFn, mentionPeople: [], initial: loaded(3, { attendees, timer }) });
    openConclude();
    const groups = within(screen.getByRole("region", { name: "Ratings" })).getAllByRole("group");
    const labels = groups.map((g) => g.getAttribute("aria-label"));
    expect(labels[0]).toBe("Rating for Avery Quill"); // their own row first
    expect(labels.filter((l) => l?.startsWith("Rating for Avery"))).toHaveLength(1); // and no second row for them
    expect(labels).not.toContain("Rating for Avery");
    expect(screen.getByText("(you)")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Avery Quill: 9" }));
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(saved(save)).toEqual(expect.arrayContaining([expect.objectContaining({ name: "Avery Quill", rating: 9 })]));
  });

  it("someone matching no attendee gets a row of their own under their sign-in name and can rate", async () => {
    const save = vi.fn().mockResolvedValue({ ok: true, version: 4, updatedAt: "t" } satisfies SaveOutcome);
    render(
      <MeetingView info={info} initial={loaded(3, { attendees, timer })} save={save as unknown as SaveFn} end={vi.fn() as unknown as EndFn} viewer={{ id: "hub-admin-9", label: "dana@example.test", name: "Dana Fenn" }} roster={roster} mentionPeople={[{ id: "hub-user-2", name: "Bo Lark" }]} hubMeetingUrl={HUB} pollMs={0} debounceMs={0} today="2026-11-13" dateLabel="Fri, Nov 13" />,
    );
    openConclude();
    expect(within(screen.getByRole("region", { name: "Ratings" })).getAllByRole("group")[0].getAttribute("aria-label")).toBe("Rating for Dana Fenn");
    fireEvent.click(screen.getByRole("button", { name: "Dana Fenn: 7" }));
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(saved(save)).toEqual(expect.arrayContaining([expect.objectContaining({ name: "Dana Fenn", rating: 7 }), expect.objectContaining({ name: "Bo Lark", rating: 8 })]));
  });
});

// 24 Nov 2026 (the owner: "yeah add"): a side load that failed (the last meeting's recaps, the owner names) used to look
// like there was nothing. The page now says it could not load them, and the meeting itself still works.
describe("a side load that failed is said, not shown as empty", () => {
  it("names what did not load and asks for a refresh", () => {
    render(<MeetingView info={info} initial={loaded()} save={vi.fn() as unknown as SaveFn} end={vi.fn() as unknown as EndFn} viewer={viewer} roster={roster} hubMeetingUrl={HUB} pollMs={0} debounceMs={0} today="2026-11-13" dateLabel="Fri, Nov 13" loadProblems={["the last meeting", "the owner names"]} />);
    expect(screen.getByTestId("load-problems").textContent).toBe("Couldn’t load the last meeting or the owner names — refresh to try again.");
    expect(screen.getByRole("button", { name: "Start meeting" })).toBeTruthy();
  });
  it("says nothing when everything loaded", () => {
    renderView();
    expect(screen.queryByTestId("load-problems")).toBeNull();
  });
});

// Port from the Leadership Hub (c00602c, its #155). Madeline, 3 Dec 2026: "from the leadership hub, i cannot add IDS
// topics to the STC DM L10. Can you please ensure all meeting attendee's can add to IDS?" The owner pickers offered only
// the meeting's people list, so its leader, or anyone else in the meeting, could not add an issue as themselves.
describe("every attendee can add an IDS issue as themselves", () => {
  const options = (select: HTMLElement) => Array.from((select as HTMLSelectElement).options).map((o) => o.value);
  const outsider = { id: viewer.id, name: "Robin Vale" };
  const ledByOutsider: Roster = { ...roster, leader: "Dana Fenn" };

  it("the New Issue window offers the meeting's leader and the signed-in person, and starts on the signed-in person", () => {
    renderView({ roster: ledByOutsider, mentionPeople: [outsider] });
    fireEvent.click(screen.getByRole("button", { name: "+ New Issue" }));
    const select = within(screen.getByRole("form", { name: "New Issue" })).getByLabelText("Issue owner");
    expect(options(select)).toEqual(["Avery Quill", "Bo Lark", "Cy Marlow", "Dana Fenn", "Robin Vale"]);
    expect((select as HTMLSelectElement).value).toBe("Robin Vale");
  });

  it("the IDS page's quick add offers them too, and starts on the signed-in person", () => {
    renderView({ roster: ledByOutsider, mentionPeople: [outsider] });
    fireEvent.click(screen.getByRole("button", { name: /\d · IDS · Issues/ }));
    const selects = screen.getAllByLabelText("Issue owner");
    expect(selects.length).toBeGreaterThan(0);
    for (const select of selects) {
      expect(options(select)).toContain("Dana Fenn");
      expect(options(select)).toContain("Robin Vale");
      expect((select as HTMLSelectElement).value).toBe("Robin Vale");
    }
  });

  it("someone already on the meeting's list is not offered twice", () => {
    renderView({ roster: { ...roster, leader: "Bo Lark" }, mentionPeople: [{ id: viewer.id, name: "Avery Quill" }] });
    fireEvent.click(screen.getByRole("button", { name: "+ New Issue" }));
    expect(options(within(screen.getByRole("form", { name: "New Issue" })).getByLabelText("Issue owner"))).toEqual(["Avery Quill", "Bo Lark", "Cy Marlow"]);
  });
});

describe('"stuck in an auto-end meeting message, the only options are to re-open and start new meeting, which i dont want to do either of" (a DM L10 attendee, 14 Dec 2026); "should be can pause resume, or close or end and save" (Pau, 15 Dec 2026)', () => {
  const sessionId = "2026-12-14T15:00:00.000Z";
  const autoEnded = (timer: Record<string, unknown> = {}) =>
    loaded(7, {
      attendees: [{ id: "att-avery", name: "Avery Quill", role: "Visionary", shared: true, rating: 8 }],
      todos: [{ id: "t1", text: "Call the landlord", owner: "Bo Lark", done: false }],
      issues: [{ id: "i1", title: "Short staffed on weekends", owner: "Cy Marlow" }],
      timer: { startedAt: null, accum: 45 * 60_000, running: false, started: true, ended: true, autoSaved: true, sessionId, leader: "hub-user-2", leaderLabel: "Bo", leaderView: "conclude", ...timer },
    });
  type Saved = { timer: Record<string, unknown>; todos: { id: string }[]; issues: { id: string }[]; attendees: { rating: number | null }[] };
  const lastSaved = (save: ReturnType<typeof vi.fn>) => (save.mock.calls.at(-1) as unknown as [string, number, Saved])[2];
  const okSave = () => vi.fn(async (): Promise<SaveOutcome> => ({ ok: true, version: 8, updatedAt: "t" }));

  it("an auto-saved meeting offers Resume, End meeting & save recap, Close and Start a new meeting; no Reopen", () => {
    renderView({ initial: autoEnded() });
    const card = within(screen.getByRole("region", { name: "Meeting over" }));
    expect(card.getByRole("heading").textContent).toBe("Auto-saved: meeting was not ended");
    expect(card.getAllByRole("button").map((b) => b.textContent)).toEqual(["Resume this meeting", "End meeting & save recap", "Close", "Start a new meeting"]);
    expect(card.queryByRole("button", { name: /reopen/i })).toBeNull();
  });

  it("Resume carries on the same meeting: same session, clock from where it stopped, this person leads with Pause", async () => {
    const save = okSave();
    renderView({ initial: autoEnded(), save: save as unknown as SaveFn });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Resume this meeting" }));
    });
    await waitFor(() => expect(save).toHaveBeenCalled());
    const doc = lastSaved(save);
    expect(doc.timer).toMatchObject({ started: true, running: true, ended: false, autoSaved: false, sessionId, accum: 45 * 60_000, leader: viewer.id });
    expect(doc.todos.map((t) => t.id)).toEqual(["t1"]);
    expect(doc.attendees[0].rating).toBe(8);
    expect(screen.queryByRole("region", { name: "Meeting over" })).toBeNull();
    expect(screen.getByRole("button", { name: "Pause the meeting clock" })).toBeTruthy();
  });

  it("End meeting & save recap saves a person's recap for the same session and drops the auto-saved mark", async () => {
    const save = okSave();
    const end = vi.fn(async () => ({ ok: true as const }));
    renderView({ initial: autoEnded(), save: save as unknown as SaveFn, end: end as unknown as EndFn });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "End meeting & save recap" }));
    });
    await waitFor(() => expect(end).toHaveBeenCalledTimes(1));
    const [key, recap] = end.mock.calls[0] as unknown as [string, { sessionId?: string; session_id?: string }];
    expect(key).toBe(info.key);
    expect(JSON.stringify(recap)).toContain(sessionId);
    await waitFor(() => expect(lastSaved(save).timer).toMatchObject({ ended: true, autoSaved: false, sessionId }));
    expect(screen.getByRole("heading", { name: "This meeting was ended and its recap saved" })).toBeTruthy();
  });

  it("Close clears the message only: clock off, recap kept, to-dos, issues and ratings untouched", async () => {
    const save = okSave();
    renderView({ initial: autoEnded(), save: save as unknown as SaveFn });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Close" }));
    });
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    const doc = lastSaved(save);
    expect(doc.timer).toMatchObject({ started: false, running: false, ended: false, sessionId: null });
    expect(doc.todos.map((t) => t.id)).toEqual(["t1"]);
    expect(doc.issues.map((i) => i.id)).toEqual(["i1"]);
    expect(doc.attendees[0].rating).toBe(8);
    expect(screen.queryByRole("region", { name: "Meeting over" })).toBeNull();
    expect(screen.getByRole("button", { name: "Start meeting" })).toBeTruthy();
  });

  // Changed on purpose 15 Dec 2026: it offered only Close and Start a new meeting, because a second End did not replace
  // the recap. Since the Hub's 20270104120000 the latest End replaces it, so a meeting someone ended can be resumed.
  it("a meeting someone ended offers the same four choices, and Resume carries on the same session", async () => {
    const save = okSave();
    renderView({ initial: autoEnded({ autoSaved: false }), save: save as unknown as SaveFn });
    const card = within(screen.getByRole("region", { name: "Meeting over" }));
    expect(card.getByRole("heading").textContent).toBe("This meeting was ended and its recap saved");
    expect(card.getAllByRole("button").map((b) => b.textContent)).toEqual(["Resume this meeting", "End meeting & save recap", "Close", "Start a new meeting"]);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Resume this meeting" }));
    });
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(lastSaved(save).timer).toMatchObject({ started: true, running: true, ended: false, sessionId, accum: 45 * 60_000, leader: viewer.id });
  });

  // Leadership Hub, 16 Dec 2026: "if i click end and save, it refreshes to this same notification. we need to be able to
  // update scorecard, rocks, IDS etc during meeting meet times". The card used to replace the meeting page until Close.
  it("after End meeting & save recap, the scorecard, rocks and IDS stay open under the card, with no new meeting", async () => {
    const save = okSave();
    const end = vi.fn(async () => ({ ok: true as const }));
    renderView({ initial: autoEnded({ autoSaved: false }), save: save as unknown as SaveFn, end: end as unknown as EndFn });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "End meeting & save recap" }));
    });
    await waitFor(() => expect(end).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("heading", { name: "This meeting was ended and its recap saved" })).toBeTruthy();
    const agenda = within(screen.getByRole("region", { name: "Agenda" }));
    expect(agenda.getByRole("button", { name: /Scorecard/ })).toBeTruthy();
    expect(agenda.getByRole("button", { name: /Rock/ })).toBeTruthy();
    await act(async () => {
      fireEvent.click(agenda.getByRole("button", { name: /IDS/ }));
    });
    expect(screen.getByText("Short staffed on weekends")).toBeTruthy();
    await waitFor(() => expect(lastSaved(save).timer).toMatchObject({ ended: true, sessionId }));
  });
});
