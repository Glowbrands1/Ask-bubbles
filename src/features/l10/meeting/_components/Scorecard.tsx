"use client";
// Copied from the Leadership Hub (src/app/meetings/_components/Scorecard.tsx); keep in step with it. See src/features/l10/README.md.

import { useState } from "react";
import { Button, cx, inputClass } from "@/features/l10/ui/ui";
import { inWeek, initials, ownerColor, weekBounds, weekRange } from "@/features/l10/lib/bloom";
import { addWeek, cellTone, formatValue, isNaCell, newestFirst, newItemId, parseCell, setCell, shortDate, type CellTone } from "@/features/l10/lib/doc";
import type { MeetingDoc, MetricFormat, ScorecardRow } from "@/features/l10/lib/types";

const TONE: Record<CellTone, string> = {
  empty: "text-muted",
  negative: "font-semibold text-red-700",
  bad: "font-semibold text-red-700",
  near: "text-ink",
  good: "font-semibold text-green-700",
  plain: "text-ink",
};

/** Bloom-style cells (the DM L10s): tinted green on goal, red off goal, and an empty box for a week not entered yet. */
const BLOOM_TONE: Record<CellTone, string> = {
  empty: "border border-dashed border-line bg-white text-muted",
  negative: "bg-[#fbe4e4] text-[#8a1c1c]",
  bad: "bg-[#fbe4e4] text-[#8a1c1c]",
  near: "bg-[#fbe4e4] text-[#8a1c1c]",
  good: "bg-[#e1f1e4] text-[#154a21]",
  plain: "bg-white text-ink",
};

/*
 * Ask Bubbles, Bloom-style: figures in the page's own font (Public Sans) at medium weight, digits lined up
 * (tabular-nums), not the bold monospace code font (the owner, 17 Nov 2026: "the numbers hurt my eyes").
 */
const BLOOM_FIGURES = "font-sans font-medium tabular-nums";

function Cell({ row, week, label, onCommit, bloom = false }: { row: ScorecardRow; week: number; label: string; onCommit: (v: number | null, na: boolean) => void; bloom?: boolean }) {
  const value = row.weeks[week] ?? null;
  const na = isNaCell(row, week);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [invalid, setInvalid] = useState(false);
  if (editing) {
    const done = () => {
      const parsed = parseCell(draft);
      // A value that is not a number is never thrown away quietly: the cell stays open and says so (Escape cancels).
      if (!parsed.ok) {
        setInvalid(true);
        return;
      }
      if (parsed.value !== value || !!parsed.na !== na) onCommit(parsed.value, !!parsed.na);
      setInvalid(false);
      setEditing(false);
    };
    return (
      <span className="flex flex-col items-end gap-0.5">
      <input
        autoFocus
        aria-label={`${row.metric} ${label}`}
        aria-invalid={invalid || undefined}
        value={draft}
        onChange={(e) => {
          setDraft(e.target.value);
          setInvalid(false);
        }}
        onBlur={done}
        onKeyDown={(e) => {
          if (e.key === "Enter") done();
          if (e.key === "Escape") {
            setInvalid(false);
            setEditing(false);
          }
        }}
        className={cx("h-9 w-[72px] rounded-md border bg-white px-1.5 text-right font-mono text-sm", invalid ? "border-[#8a1c1c]" : "border-bronze")}
      />
      {invalid && (
        <span role="alert" className="text-[11px] font-semibold text-[#8a1c1c]">
          Not a number. Type a number, N/A, or leave it empty. Esc to cancel.
        </span>
      )}
      </span>
    );
  }
  const tone = na ? "plain" : cellTone(row, value);
  return (
    <button
      type="button"
      onClick={() => {
        setDraft(na ? "N/A" : value == null ? "" : String(value));
        setEditing(true);
      }}
      aria-label={`${row.metric} ${label}: ${na ? "N/A" : formatValue(value, row.format)}`}
      data-tone={tone}
      data-na={na || undefined}
      className={cx("min-h-9 w-full min-w-[64px] rounded-md px-1.5 py-1 text-right text-sm whitespace-nowrap hover:ring-2 hover:ring-gold/60", bloom ? cx(BLOOM_FIGURES, BLOOM_TONE[tone]) : cx("font-mono", TONE[tone]), na && "text-muted")}
    >
      {na ? "N/A" : bloom && value == null ? "" : formatValue(value, row.format)}
    </button>
  );
}

export function Scorecard({
  doc,
  edit,
  people,
  bloom = false,
  today = "",
  wide,
  onWide,
  byLocation = false,
}: {
  doc: MeetingDoc;
  edit: (fn: (d: MeetingDoc) => MeetingDoc) => void;
  people: string[];
  /** Laid out like Bloom Growth's scorecard (the DM L10s). */
  bloom?: boolean;
  today?: string;
  /** Ask Bubbles: the table uses the whole page (the agenda column hidden); with `onWide`, a Full width / Collapse button. */
  wide?: boolean;
  onWide?: (wide: boolean) => void;
  /** The scorecard is set up by store (config.ts scorecardByLocation): each store's divider, and no Who column. */
  byLocation?: boolean;
}) {
  const order = newestFirst(doc);
  const [metric, setMetric] = useState("");
  const [owner, setOwner] = useState(people[0] ?? "");
  const [goal, setGoal] = useState("");
  const [format, setFormat] = useState<MetricFormat>("percent");
  const [higher, setHigher] = useState(true);
  /*
   * Ask Bubbles, Bloom-style: the form is closed until "Add metric" is pressed, a button next to "Add week" (Marissa's
   * email, 17 Nov 2026: "Can we make the add metric a tab like the add week that then expands when you need to add
   * something, right now it gets a bit confusing.").
   */
  const [adding, setAdding] = useState(false);

  const addMetric = () => {
    if (!metric.trim()) return;
    const goalValue = Number(goal.replace(/[^0-9.-]/g, "")) || 0;
    const row: ScorecardRow = {
      id: newItemId(),
      metric: metric.trim(),
      owner,
      goal: goal.trim() || `${higher ? "≥" : "≤"} ${goalValue}`,
      goalValue,
      higherIsBetter: higher,
      format,
      weeks: doc.weekEndings.map(() => null),
    };
    edit((d) => ({ ...d, scorecard: [...d.scorecard, row] }));
    setMetric("");
    setGoal("");
  };

  const form = (
    <div className="rounded-[10px] border border-dashed border-line bg-cream/60 p-3 print:hidden" data-testid="add-metric">
      <div className="mb-2 flex items-center justify-between gap-2 text-xs font-bold text-muted">
        Add metric
        {bloom && (
          <Button variant="link" onClick={() => setAdding(false)}>
            Done
          </Button>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input aria-label="Metric name" value={metric} onChange={(e) => setMetric(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addMetric()} placeholder="Metric name…" className={cx(inputClass, "min-w-[220px] flex-1")} />
        <select aria-label="Metric owner" value={owner} onChange={(e) => setOwner(e.target.value)} className={cx(inputClass, "w-44")}>
          {people.map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
        <input aria-label="Goal" value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="Goal, e.g. ≥ 7%" className={cx(inputClass, "w-36")} />
        <select aria-label="Format" title="Unit" value={format} onChange={(e) => setFormat(e.target.value as MetricFormat)} className={cx(inputClass, "w-32")}>
          <option value="percent">Percent</option>
          <option value="currency">Currency</option>
          <option value="number">Number</option>
        </select>
        <select aria-label="Direction" value={higher ? "higher" : "lower"} onChange={(e) => setHigher(e.target.value === "higher")} className={cx(inputClass, "w-36")}>
          <option value="higher">Higher is better</option>
          <option value="lower">Lower is better</option>
        </select>
        <Button variant="primary" disabled={!metric.trim()} onClick={addMetric}>
          Add metric
        </Button>
      </div>
    </div>
  );

  return (
    <div className="flex flex-col gap-3">
      {bloom ? (
        /*
         * Ask Bubbles: the buttons first, on the left, where they are seen (the owner, 17 Nov 2026: "make 'add week'
         * button visible"; it sat at the far right, off screen on a narrow window). On a phone they wrap.
         */
        <div className="flex flex-wrap items-center gap-2 print:hidden" data-testid="scorecard-toolbar">
          <Button variant="primary" onClick={() => edit(addWeek)}>
            + Add week
          </Button>
          <Button variant="outline" aria-expanded={adding} aria-controls="add-metric-form" onClick={() => setAdding((a) => !a)}>
            Add metric
          </Button>
          {onWide && (
            <Button variant="outline" aria-pressed={!!wide} title={wide ? "Show the agenda again" : "Hide the agenda so the table uses the whole page"} onClick={() => onWide(!wide)}>
              {wide ? "⤡ Collapse" : "⤢ Full width"}
            </Button>
          )}
          <p className="m-0 basis-full text-sm text-muted sm:ml-auto sm:basis-auto">Most recent week first. Tap any cell to edit.</p>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="m-0 text-sm text-muted print:hidden">Most recent week first. Tap any cell to edit.</p>
          <Button variant="outline" className="print:hidden" onClick={() => edit(addWeek)}>
            Add week
          </Button>
        </div>
      )}
      {/* Bloom-style: the form opens above the table when "Add metric" is pressed. */}
      {bloom && adding && <div id="add-metric-form">{form}</div>}
      {doc.scorecard.length > 0 && bloom ? (
        <BloomTable doc={doc} edit={edit} order={order} today={today} byLocation={byLocation} people={people} />
      ) : doc.scorecard.length === 0 ? (
        <p className="m-0 rounded-[10px] border border-dashed border-line p-4 text-sm text-muted">No metrics yet. {bloom ? "Press Add metric to add the first one." : "Add the first one below."}</p>
      ) : (
        <div className="overflow-x-auto rounded-[10px] border border-line bg-white shadow-card">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className={tableHead}>
                <th className="sticky left-0 z-10 bg-ink px-4 py-2.5 text-left">Metric</th>
                <th className="px-3 py-2.5 text-left">Owner</th>
                <th className="px-3 py-2.5 text-left">Goal</th>
                {order.map((i) => (
                  <th key={i} className="px-2 py-2.5 text-right font-mono">
                    {shortDate(doc.weekEndings[i])}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {doc.scorecard.map((r) => (
                <tr key={r.id} className="border-t border-rule">
                  <td className="sticky left-0 z-10 min-w-[170px] bg-white px-4 py-2 font-semibold">
                    <span className="flex items-center justify-between gap-2">
                      {r.metric}
                      <button
                        type="button"
                        aria-label={`Remove metric ${r.metric}`}
                        title="Remove metric"
                        className="rounded px-1 text-xs text-muted hover:bg-cream hover:text-[#8a1c1c] print:hidden"
                        onClick={() => edit((d) => ({ ...d, scorecard: d.scorecard.filter((x) => x.id !== r.id) }))}
                      >
                        ✕
                      </button>
                    </span>
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap text-muted">{r.owner}</td>
                  <td className="px-3 py-2 font-mono whitespace-nowrap text-muted">{r.goal}</td>
                  {order.map((i) => (
                    <td key={i} className="px-1 py-1">
                      <Cell row={r} week={i} label={shortDate(doc.weekEndings[i]) || `week ${i + 1}`} onCommit={(v, na) => edit((d) => setCell(d, r.id, i, v, na))} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!bloom && form}
    </div>
  );
}

const tableHead = "bg-ink text-xs font-bold tracking-[0.06em] text-gold-head";

/**
 * The scorecard as Bloom Growth lays it out (the DM L10s; the owner's request, 15 Nov 2026): Who (the owner's initials,
 * full name on hover), Metric, Goal, then the weeks newest first, each headed by its range ("2 Nov / 8 Nov") with this
 * week shaded. Rows are grouped by owner with a gap between groups; older weeks scroll sideways. Same cells, same saves.
 * Each group starts with a divider row naming it, so each store's metrics stand apart on the GM L10 (QA, 19 Nov 2026:
 * a divider around each store, "It will make it easier to view"). Same row as the sibling app's.
 */
function BloomTable({ doc, edit, order, today, byLocation = false, people = [] }: { doc: MeetingDoc; edit: (fn: (d: MeetingDoc) => MeetingDoc) => void; order: number[]; today: string; byLocation?: boolean; people?: string[] }) {
  // On a store scorecard (QA, 7 Dec 2026: "keep a stable order (sort by store name), and make grouping tolerant of
  // spacing/case differences"): owners are grouped whatever their spacing or case; the meeting's people (the DMs'
  // district rows) come first as they are, then the stores sorted by name. Other scorecards group by owner as before.
  const key = (owner: string) => (byLocation ? owner.replace(/\s+/g, " ").trim().toLowerCase() : owner);
  const byKey = new Map<string, [string, ScorecardRow[]]>();
  for (const r of doc.scorecard) {
    const k = key(r.owner);
    const g = byKey.get(k);
    if (g) g[1].push(r);
    else byKey.set(k, [r.owner.replace(/\s+/g, " ").trim(), [r]]);
  }
  const isPerson = (k: string) => people.some((p) => key(p) === k);
  const entries = [...byKey];
  const groups = new Map<string, ScorecardRow[]>(
    (byLocation
      ? [...entries.filter(([k]) => isPerson(k)), ...entries.filter(([k]) => !isPerson(k)).sort(([, [a]], [, [b]]) => a.localeCompare(b, "en", { sensitivity: "base" }))]
      : entries
    ).map(([, [label, rows]]) => [label, rows]),
  );
  // A store scorecard (the BCS GM L10) has no Who column: each store's divider already names it (Pau, 7 Dec 2026).
  const who = !byLocation;
  const current = (i: number) => inWeek(doc.weekEndings[i], today);
  return (
    <div className="overflow-x-auto rounded-[10px] border border-line bg-white shadow-card" data-testid="bloom-scorecard">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className={tableHead}>
            {who && (
              <th scope="col" className="sticky left-0 z-10 w-12 bg-ink px-3 py-2.5 text-left">
                Who
              </th>
            )}
            <th scope="col" className="px-3 py-2.5 text-left">
              Metric
            </th>
            <th scope="col" className="px-3 py-2.5 text-left">
              Goal
            </th>
            {order.map((i) => (
              <th key={i} scope="col" data-current={current(i) ? "true" : undefined} data-current-week={current(i) ? "" : undefined} className={cx("px-2 py-2 text-right leading-tight whitespace-nowrap", BLOOM_FIGURES)}>
                {(() => {
                  // Two lines, start over end ("9 Nov" / "15 Nov"); the slash is kept for screen readers.
                  const b = weekBounds(doc.weekEndings[i]);
                  if (!b) return weekRange(doc.weekEndings[i]);
                  return (
                    <>
                      <span className="block" data-week-start>
                        {b.start}
                      </span>
                      <span className="sr-only"> / </span>
                      <span className="block" data-week-end>
                        {b.end}
                      </span>
                    </>
                  );
                })()}
              </th>
            ))}
          </tr>
        </thead>
        {[...groups].map(([owner, rows]) => (
          <tbody key={owner} aria-label={`${owner}'s metrics`} className="border-t-[10px] border-cream first-of-type:border-t-0">
            <tr data-group-row className="border-t-2 border-ink/70 bg-cream/70">
              <th scope="rowgroup" colSpan={(who ? 3 : 2) + order.length} className="px-3 py-1.5 text-left text-sm">
                <span className="sticky left-3 font-bold">{owner}</span>
              </th>
            </tr>
            {rows.map((r) => (
              <tr key={r.id} data-owner-row={ownerColor(owner)} className="border-t border-rule">
                {who && (
                  <td className="sticky left-0 z-10 bg-white px-3 py-2">
                    <span title={owner} data-owner-color={ownerColor(owner)} className="flex size-8 items-center justify-center rounded-full text-[11px] font-bold">
                      <span aria-hidden>{initials(owner)}</span>
                      <span className="sr-only">{owner}</span>
                    </span>
                  </td>
                )}
                <td className="min-w-[120px] px-3 py-2 font-semibold sm:min-w-[170px]">
                  <span className="flex items-center justify-between gap-2">
                    {r.metric}
                    <button
                      type="button"
                      aria-label={`Remove metric ${r.metric}`}
                      title="Remove metric"
                      className="rounded px-1 text-xs text-muted hover:bg-cream hover:text-[#8a1c1c] print:hidden"
                      onClick={() => edit((d) => ({ ...d, scorecard: d.scorecard.filter((x) => x.id !== r.id) }))}
                    >
                      ✕
                    </button>
                  </span>
                </td>
                <td className={cx("px-3 py-2 whitespace-nowrap text-muted", BLOOM_FIGURES)}>{r.goal}</td>
                {order.map((i) => (
                  <td key={i} data-current-week={current(i) ? "" : undefined} className="px-1 py-1">
                    <Cell bloom row={r} week={i} label={weekRange(doc.weekEndings[i]) || `week ${i + 1}`} onCommit={(v, na) => edit((d) => setCell(d, r.id, i, v, na))} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </div>
  );
}
