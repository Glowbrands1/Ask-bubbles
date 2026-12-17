// @vitest-environment jsdom

import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import { ReportBand } from "./report-frame";

afterEach(cleanup);

/**
 * Pau, 17 Dec 2026, on the Store Performance header: "add a note here like Daily reports added every 6:50AM CT and
 * refreshed at 6:00PM CT to catch any timecard edits managers made that day. make it red".
 */
describe("the report band's note", () => {
  const NOTE =
    "Daily reports are added every day at 6:50 AM CT and refreshed at 6:00 PM CT to catch any timecard edits managers made that day.";

  it("shows the note in red under the description", () => {
    render(<ReportBand title="Store Performance" description="Sales, labor and production." note={NOTE} />);
    const note = screen.getByText(NOTE);
    expect(note.className).toContain("text-[#8b0000]");
  });

  it("renders no note line when none is given", () => {
    const { container } = render(<ReportBand title="Store Performance" description="Sales, labor and production." />);
    expect(container.querySelector(".text-\\[\\#8b0000\\]")).toBeNull();
  });
});
