import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

/**
 * CHAT_PARALLEL_LOADS_ENABLED (ported from the sibling app; QA's conditions, 9 Nov 2026): a load started early is
 * always awaited on the same turn, so a turn never pays for a read it would not have made, and the two loads that write
 * never write on a turn that would not have written. Read from the source: between where the loads start and where each
 * is awaited, nothing returns.
 *
 * This app's answer path is ordered differently from the sibling's (QA's note when the port was deferred): the direct
 * entity lookup, the search (which throws when it fails) and a pinned rule document that refuses all stop the turn
 * after the query rewrite, so the reads start after the last of them, not before the rewrite. The sibling's later
 * early start of the few-shot read (before its query rewrite) is not ported: FEWSHOT_EXAMPLES is off in this app's
 * production, so it would save nothing here.
 */
const SOURCE = readFileSync("src/lib/ai/server-ask.ts", "utf8");

function between(from: string, to: string): string {
  const start = SOURCE.indexOf(from);
  const end = SOURCE.indexOf(to, start);
  expect(start, `"${from}" is in server-ask.ts`).toBeGreaterThan(-1);
  expect(end, `"${to}" follows it`).toBeGreaterThan(start);
  return SOURCE.slice(start, end);
}

describe("CHAT_PARALLEL_LOADS: what starts early is awaited on the same turn", () => {
  it("the reads start once, after the turn's last early return, and nothing returns before their last await", () => {
    expect(SOURCE.match(/turnReads\(\{/g)).toHaveLength(1);
    const span = between("const reads = chatParallelLoadsEnabled()", "reads?.cited ?? citedManualGrounding");
    expect(span).not.toMatch(/\breturn\b/);
    const reads = SOURCE.indexOf("const reads = chatParallelLoadsEnabled()");
    // The form paths, the direct lookup, a failed search and a refusing rule document all stop the turn before the reads start.
    expect(SOURCE.indexOf("const understood = askedQuestion ? null : await understandFormTurn({")).toBeLessThan(reads);
    expect(SOURCE.indexOf("if (entities.direct) return entities.direct;")).toBeLessThan(reads);
    expect(SOURCE.indexOf('"The company knowledge base could not be searched, so no answer was produced.')).toBeLessThan(reads);
    expect(SOURCE.indexOf("content: refused.entry.unavailableMessage,")).toBeLessThan(reads);
    // Nothing reassigns the turn after they start.
    expect(SOURCE.slice(reads, SOURCE.indexOf("reads?.cited ?? citedManualGrounding"))).not.toMatch(/\brequest = /);
  });

  it("the two loads that write start once, after the memory read, and nothing returns before their awaits", () => {
    expect(SOURCE.match(/turnWrites\(\{/g)).toHaveLength(1);
    expect(SOURCE.indexOf("const personMemory = await memoryPromise;")).toBeLessThan(SOURCE.indexOf("const writes = reads ? turnWrites("));
    const span = between("const writes = reads ? turnWrites(", "writes?.longContext ??");
    expect(span).not.toMatch(/\breturn\b/);
    // Only the system prompt's build lies between: the recalled memory is awaited inside its argument object, as before.
    expect(span).toMatch(/recalledMemory: await \(writes\?\.recalled \?\? recalledMemoryBlock\(request, actor\)\)/);
  });

  it("each early load's await falls back to the same call: never both", () => {
    for (const [started, call] of [
      ["reads?.reviews", "loadGoogleReviewsChatBlock("],
      ["reads?.fewShot", "loadFewShotBlock("],
      ["reads?.data", "loadChatDataBlock("],
      ["reads?.cited", "citedManualGrounding("],
      ["writes?.recalled", "recalledMemoryBlock("],
      ["writes?.longContext", "prepareLongContext("],
    ] as const) {
      expect(SOURCE, `${started} ?? ${call}`).toContain(`${started} ??`);
      expect(SOURCE.slice(SOURCE.indexOf(`${started} ??`), SOURCE.indexOf(`${started} ??`) + 200)).toContain(call);
    }
  });

  it("server-ask.ts adds no .catch( of its own (held() lives in held-promise.ts)", () => {
    expect(SOURCE.match(/\.catch\(/g)?.length ?? 0).toBe(0);
  });
});
