// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";

import { RichText } from "./rich-text";

afterEach(cleanup);

/**
 * The 14 September review, from the restricted session:
 *
 *   "Markdown tables are rendering as raw text. The location list appeared with
 *    literal pipes — `| Location | AOV | |---|---|` — instead of displaying as a
 *    formatted table."
 */

const LOCATION_TABLE = [
  "Here are the locations:",
  "",
  "| Location | AOV | Visits |",
  "|---|---:|---:|",
  "| Testville Downtown | $3.54 | 150 |",
  "| Example Location 101 | $0.19 | 105 |",
  "",
  "That is the whole list.",
].join("\n");

describe("markdown tables render as tables", () => {
  it("renders a table element rather than a paragraph of pipes", () => {
    render(<RichText content={LOCATION_TABLE} />);

    const table = screen.getByRole("table");
    expect(table).toBeTruthy();
    // The literal source must not survive anywhere on screen.
    expect(document.body.textContent).not.toContain("|---|");
    expect(document.body.textContent).not.toContain("| Location |");
  });

  it("puts the header row in column headers", () => {
    render(<RichText content={LOCATION_TABLE} />);
    const headers = screen.getAllByRole("columnheader").map((cell) => cell.textContent);
    expect(headers).toEqual(["Location", "AOV", "Visits"]);
  });

  it("puts every body row in the table", () => {
    render(<RichText content={LOCATION_TABLE} />);
    const rows = within(screen.getByRole("table")).getAllByRole("row");
    // One header row plus two locations.
    expect(rows).toHaveLength(3);
    expect(rows[1].textContent).toContain("Testville Downtown");
    expect(rows[1].textContent).toContain("$3.54");
    expect(rows[2].textContent).toContain("Example Location 101");
  });

  it("keeps the prose around it as prose", () => {
    render(<RichText content={LOCATION_TABLE} />);
    expect(screen.getByText("Here are the locations:")).toBeTruthy();
    expect(screen.getByText("That is the whole list.")).toBeTruthy();
  });

  it("honours the delimiter row's alignment", () => {
    render(<RichText content={LOCATION_TABLE} />);
    const headers = screen.getAllByRole("columnheader");
    expect(headers[0].className).toContain("text-left");
    expect(headers[1].className).toContain("text-right");
    expect(headers[2].className).toContain("text-right");
  });

  it("renders a table written without the outer pipes", () => {
    render(
      <RichText
        content={["Location | AOV", "--- | ---", "Example Location 104 | $3.25"].join("\n")}
      />,
    );
    expect(screen.getAllByRole("columnheader").map((c) => c.textContent)).toEqual([
      "Location",
      "AOV",
    ]);
    expect(screen.getByRole("table").textContent).toContain("Example Location 104");
  });

  it("still renders bold inside a cell", () => {
    render(
      <RichText
        content={["| Location | Note |", "|---|---|", "| Example Location 104 | **check this** |"].join("\n")}
      />,
    );
    expect(screen.getByText("check this").tagName).toBe("STRONG");
  });

  it("pads a short row so cells never shift into the wrong column", () => {
    render(
      <RichText
        content={[
          "| Location | AOV | Visits |",
          "|---|---|---|",
          "| Example Location 104 | $3.25 |",
        ].join("\n")}
      />,
    );
    const cells = within(screen.getByRole("table")).getAllByRole("cell");
    expect(cells).toHaveLength(3);
    expect(cells[0].textContent).toBe("Example Location 104");
    expect(cells[1].textContent).toBe("$3.25");
    expect(cells[2].textContent).toBe("");
  });
});

describe("a table is a table, and a sentence with a pipe is not", () => {
  it("leaves prose containing a pipe alone", () => {
    render(<RichText content="Revenue | AOV is not a table without a delimiter row." />);
    expect(screen.queryByRole("table")).toBeNull();
    expect(
      screen.getByText("Revenue | AOV is not a table without a delimiter row."),
    ).toBeTruthy();
  });

  it("does not promote a lone delimiter-looking line", () => {
    render(<RichText content="Some text\n---\nMore text" />);
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("keeps an escaped pipe inside its own cell", () => {
    render(
      <RichText content={["| Measure | Formula |", "|---|---|", "| AOV | a \\| b |"].join("\n")}
      />,
    );
    const cells = within(screen.getByRole("table")).getAllByRole("cell");
    expect(cells).toHaveLength(2);
    expect(cells[1].textContent).toBe("a | b");
  });
});

describe("no raw HTML path exists", () => {
  it("renders markup in the assistant's text as text", () => {
    render(
      <RichText
        content={[
          "| Location | Note |",
          "|---|---|",
          "| <img src=x onerror=alert(1)> | <b>bold?</b> |",
        ].join("\n")}
      />,
    );

    const table = screen.getByRole("table");
    // Escaped, not parsed: the text is on screen and no element was created.
    expect(table.textContent).toContain("<img src=x onerror=alert(1)>");
    expect(table.querySelector("img")).toBeNull();
    expect(table.querySelector("b")).toBeNull();
  });

  it("escapes markup in ordinary prose too", () => {
    render(<RichText content="<script>alert(1)</script>" />);
    expect(document.querySelector("script")).toBeNull();
    expect(screen.getByText("<script>alert(1)</script>")).toBeTruthy();
  });

  it("does not use dangerouslySetInnerHTML anywhere in the module", async () => {
    const { readFileSync } = await import("node:fs");
    const source = readFileSync("src/components/rich-text.tsx", "utf8");
    /*
     * The PROP, not the word — the module's own header names it to say it is
     * not used, and a bare substring check would fail on the explanation while
     * passing on a comment that removed it.
     */
    expect(source).not.toMatch(/dangerouslySetInnerHTML\s*[=:]/);
  });
});

/**
 * ============================================================================
 * A WHOLE ASK BUBBLES ANSWER, NOT A FEATURE AT A TIME
 * ============================================================================
 *
 * Every test above exercises one construct in isolation, and all of them passed
 * while the reported defect was live: "The location list appeared with literal
 * pipes." A real answer is a heading, then prose, then a table, then bullets,
 * then prose again — and the bugs in this module have always been at the
 * BOUNDARIES between those, where a block ends and the next begins.
 *
 * So this renders one answer of the shape the report briefing actually
 * produces, and asserts the whole thing: the table is a table, the bullets are
 * a list, the prose either side survives, and no pipe or asterisk is left on
 * screen for a reader to see.
 */
describe("a complete assistant answer", () => {
  const ANSWER = [
    "### Sales Totals — 12 September",
    "",
    "Across your locations AOV came in at **$2.25**, weighted by each location's own tans.",
    "",
    "| Location | AOV | Visits |",
    "| --- | ---: | ---: |",
    "| Testville Downtown | $2.38 | 102 |",
    "| Example Location 101 | $1.28 | 65 |",
    "| Example Location 103 132nd and Maple | n/a | 74 |",
    "",
    "Two things stand out:",
    "",
    "- **Example Location 103 132nd and Maple** reports a AOV of zero, which is a data question rather than a performance finding.",
    "- The spread between the strongest and weakest location is **$1.10**.",
    "",
    "Product attachment is the behaviour behind that gap.",
  ].join("\n");

  it("renders the table as a table, with every location in it", () => {
    render(<RichText content={ANSWER} />);

    const table = screen.getByRole("table");
    expect(table).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "Location" })).toBeTruthy();
    for (const location of [
      "Testville Downtown",
      "Example Location 101",
      "Example Location 103 132nd and Maple",
    ]) {
      expect(screen.getByRole("cell", { name: location })).toBeTruthy();
    }
  });

  it("renders the bullets as a list rather than as dashed prose", () => {
    render(<RichText content={ANSWER} />);

    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0].textContent).toContain("Example Location 103 132nd and Maple");
    expect(items[1].textContent).toContain("$1.10");
  });

  it("renders the heading as a heading", () => {
    render(<RichText content={ANSWER} />);

    expect(screen.getByRole("heading", { name: /Sales Totals — 12 September/ })).toBeTruthy();
  });

  it("keeps the prose on both sides of the table", () => {
    const { container } = render(<RichText content={ANSWER} />);
    const text = container.textContent ?? "";

    expect(text).toContain("weighted by each location's own tans");
    expect(text).toContain("Product attachment is the behaviour behind that gap.");
  });

  it("leaves NO markdown punctuation on screen", () => {
    /*
     * THE REPORTED DEFECT, stated as the assertion it always should have been.
     * A reader must not see a pipe, an asterisk, a hash or a leading dash
     * anywhere in a rendered answer — those are instructions to the renderer,
     * and every one of them on screen is a renderer that did not run.
     */
    const { container } = render(<RichText content={ANSWER} />);
    const text = container.textContent ?? "";

    expect(text).not.toContain("|");
    expect(text).not.toContain("**");
    expect(text).not.toContain("###");
    expect(text).not.toMatch(/(^|\n)\s*-\s/);
  });
});

/**
 * Report links are an allowlist read from the registry.
 *
 * CHANGED ON PURPOSE (Pau, 14 Dec 2026): this used to assert that nothing links, because Buff City Soap had no live
 * report. Store Performance is now live, so the Reports root is on the allowlist and links; anything off the allowlist
 * (an outside site) still stays the text it was. (`rich-text-report-links.dom.test.tsx` covers the links in full.)
 */
describe("links, with Store Performance live", () => {
  it("links the Reports root and leaves an outside link as the text it was", () => {
    const content = "Open [Reports](/reports) or [Power BI](https://app.powerbi.com).";
    render(<RichText content={content} />);

    const links = screen.getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual(["/reports"]);
    expect(document.body.textContent).toBe("Open Reports or [Power BI](https://app.powerbi.com).");
  });
});

/*
 * NEXT_PUBLIC_REPLY_QUOTE_LINES_ENABLED (QA's Bubbles 17p live check, 12 Nov 2026; names invented): STEP_B_REPLY_KEEPS_LINES'
 * edit reply quotes the field line by line, and the chat showed it as one line with ">" between the parts.
 */
const QUOTED_REPLY =
  "Changed Observation of Offense to:\n> Observed:\n> Gideon Vale was late to his opening shift on 11/10/26.\n> Expectation: Gideon Vale is expected to arrive on time.";

describe("an edit reply quoted line by line", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("flag on: each quoted line is its own line in one quote, never \">\" separators", () => {
    vi.stubEnv("NEXT_PUBLIC_REPLY_QUOTE_LINES_ENABLED", "true");
    const { container } = render(<RichText content={QUOTED_REPLY} />);
    const quote = container.querySelector("blockquote");
    expect(quote).not.toBeNull();
    const lines = Array.from(quote!.children).map((child) => child.textContent);
    expect(lines).toEqual([
      "Observed:",
      "Gideon Vale was late to his opening shift on 11/10/26.",
      "Expectation: Gideon Vale is expected to arrive on time.",
    ]);
    expect(container.textContent).not.toContain(">");
    expect(screen.getByText("Changed Observation of Offense to:")).toBeTruthy();
  });

  it("flag on: a bare \">\" is a gap between sections", () => {
    vi.stubEnv("NEXT_PUBLIC_REPLY_QUOTE_LINES_ENABLED", "true");
    const { container } = render(<RichText content={"> Observed:\n> late\n>\n> Expectation: on time"} />);
    expect(container.querySelector("blockquote")!.children).toHaveLength(4);
  });

  it("flag off: as before (one paragraph)", () => {
    vi.stubEnv("NEXT_PUBLIC_REPLY_QUOTE_LINES_ENABLED", "");
    const { container } = render(<RichText content={QUOTED_REPLY} />);
    expect(container.querySelector("blockquote")).toBeNull();
  });
});

/**
 * Pau, 28 Nov 2026: "make sure if sunny or bubble direct them to a page, make sure its clickable". Given the pages
 * the person may open (`usePageLinks`), a page the answer names is a link to it; anything else stays text.
 */
describe("make sure if sunny or bubble direct them to a page, make sure its clickable", () => {
  const PAGES = [
    { href: "/forms/monitoring", names: ["Forms Register"] },
    { href: "/calendar", names: ["Calendar"] },
    { href: "/", names: ["Home page"] },
    { href: "/whats-new", names: ["What's New"] },
    { href: "/meetings/bcs-dm", names: ["DM L10", "L10"] },
  ];
  const linkTo = (name: string) => screen.getByRole("link", { name }).getAttribute("href");

  it("the L10 is a link to the person's own meeting", () => {
    render(<RichText content="The DM L10 is kept on the L10 page. I cannot change it from the chat." pageLinks={PAGES} />);
    expect(linkTo("DM L10")).toBe("/meetings/bcs-dm");
    expect(linkTo("L10")).toBe("/meetings/bcs-dm");
  });

  it("a page named in a sentence, in bold or in a list is a link", () => {
    render(<RichText content={"Open the **Forms Register** to see it.\n\n- Check your Calendar for the follow-up.\n- The latest figures are on the Home page."} pageLinks={PAGES} />);
    expect(linkTo("Forms Register")).toBe("/forms/monitoring");
    expect(linkTo("Calendar")).toBe("/calendar");
    expect(linkTo("Home page")).toBe("/");
  });

  it("a curly apostrophe still links", () => {
    render(<RichText content="See What’s New." pageLinks={PAGES} />);
    expect(linkTo("What’s New")).toBe("/whats-new");
  });

  it("a [label](/path) to one of the person's pages is a link; any other path or a web address stays text", () => {
    render(<RichText content="Open [your calendar](/calendar), not [users](/admin/users) or [this](https://example.com)." pageLinks={PAGES} />);
    expect(linkTo("your calendar")).toBe("/calendar");
    expect(screen.queryByRole("link", { name: "users" })).toBeNull();
    expect(screen.queryByRole("link", { name: "this" })).toBeNull();
  });

  it("a page the person cannot open, lowercase words and headings stay text", () => {
    render(<RichText content={"### Calendar\n\nHere is your calendar and their Home address. Integrations are set up by an administrator."} pageLinks={PAGES} />);
    expect(screen.queryAllByRole("link")).toEqual([]);
  });

  it("with no pages given (an answer outside the signed-in app), names stay text as before", () => {
    render(<RichText content="Open the Forms Register." />);
    expect(screen.queryAllByRole("link")).toEqual([]);
  });
});
