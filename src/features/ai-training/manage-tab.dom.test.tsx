// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

/**
 * THE BELL'S LINK OPENS THE SUBMISSIONS TAB. A training submission rings the
 * reviewers' bell (`src/lib/ai-training/notify.ts`), and the notification links
 * to /ai-training/manage?tab=submissions, so Manage training must open on that
 * tab rather than on Lessons.
 */

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), replace: vi.fn(), push: vi.fn() }) }));
vi.mock("./actions", () => ({
  addTrackAction: vi.fn(),
  deleteLessonAction: vi.fn(),
  importTableAction: vi.fn(),
  moveLessonAction: vi.fn(),
  publishEverythingToHubAction: vi.fn(),
  reviewSubmissionAction: vi.fn(),
  saveModuleAction: vi.fn(),
  savePageAction: vi.fn(),
  setLessonStatusAction: vi.fn(),
}));

const { ManageScreen } = await import("./manage-screen");

const data = {
  catalog: {
    tracks: [{ id: "11111111-1111-4111-8111-111111111111", slug: "claude", title: "Claude", sortOrder: 0 }],
    modules: [],
    lessons: [],
  },
  pages: [],
  submissions: [],
} as unknown as Parameters<typeof ManageScreen>[0]["data"];

beforeAll(() => {
  // jsdom has no layout; the Lessons tab measures itself.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as never;
});
afterEach(cleanup);

describe("Manage training's first tab", () => {
  it("opens on Submissions from the bell's link", () => {
    render(<ManageScreen problem={null} data={data} initialTab="submissions" />);
    expect(screen.getByRole("tab", { name: /Submissions/ }).getAttribute("aria-selected")).toBe("true");
  });

  it("opens on Lessons otherwise, and ignores a tab it does not have", () => {
    render(<ManageScreen problem={null} data={data} initialTab="nonsense" />);
    expect(screen.getByRole("tab", { name: /Lessons/ }).getAttribute("aria-selected")).toBe("true");
  });
});

describe("Manage training's Lessons tab", () => {
  it("offers Publish everything to Leadership Hub only when the Hub is set up", () => {
    const { unmount } = render(<ManageScreen problem={null} data={data} otherAppName="Ask Sunny" />);
    expect(screen.queryByRole("button", { name: /Publish everything to Leadership Hub/ })).toBeNull();
    unmount();
    render(<ManageScreen problem={null} data={data} otherAppName="Ask Sunny" hubName="Leadership Hub" />);
    expect(screen.getByRole("button", { name: /Publish everything to Leadership Hub/ })).toBeTruthy();
  });
});
