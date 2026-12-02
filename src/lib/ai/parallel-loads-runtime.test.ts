import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * CHAT_PARALLEL_LOADS_ENABLED (ported from the sibling app; the owner, 29 Nov 2026: "faster chat replies"), run through
 * the real answer path (`answerQuestion`) with only the loads' own modules and the model call stood in.
 *
 * 1. The flag changes timing only: for each turn below, what the model is given (system prompt, report data, grounding,
 *    memory, history, summary) and the reply are byte-for-byte the same with the flag off and on, and the same loads
 *    are called with the same inputs.
 * 2. The loads overlap: off, one load runs at a time; on, the reads run side by side.
 * 3. Errors are handled as before: a failing Google-reviews read fails the turn the same way, and neither load that
 *    writes runs; a manual read that fails still leaves the reviews block in the answer.
 */

const FLAGS = [
  "CHAT_PARALLEL_LOADS_ENABLED",
  "GOOGLE_REVIEWS_IN_CHAT_ENABLED",
  "CHAT_DATA_TOOLS_ENABLED",
  "LONG_CONTEXT_ENABLED",
  "CHAT_MEMORY_ENABLED",
  "POLICY_CITATION_ENABLED",
  "FEWSHOT_EXAMPLES_ENABLED",
  "FULL_MANUAL_CONTEXT_ENABLED",
  "QUERY_REWRITE_ENABLED",
  "INTENT_EXTRACTION_ENABLED",
  "CHAT_TRACE_ENABLED",
];
const SAVED = Object.fromEntries(FLAGS.map((name) => [name, process.env[name]]));

const state = vi.hoisted(() => ({
  claudeInput: null as Record<string, unknown> | null,
  events: [] as string[],
  calls: [] as string[],
  inFlight: 0,
  maxInFlight: 0,
  delayMs: 15,
  reviewsFail: false,
  manualFails: false,
}));

/** A stand-in load: logs its start and end, counts how many run at once, and resolves after a short delay. */
const tracked = vi.hoisted(() => async <T,>(name: string, args: unknown, value: () => T): Promise<T> => {
  state.calls.push(`${name} ${JSON.stringify(args)}`);
  state.events.push(`start ${name}`);
  state.inFlight += 1;
  state.maxInFlight = Math.max(state.maxInFlight, state.inFlight);
  try {
    await new Promise((resolve) => setTimeout(resolve, state.delayMs));
    return value();
  } finally {
    state.inFlight -= 1;
    state.events.push(`end ${name}`);
  }
});

vi.mock("server-only", () => ({}));

vi.mock("@/lib/config/server-env", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/config/server-env")>()),
  liveReadiness: () => ({ mode: "live", missing: [], problems: [], ready: true }),
  supabaseReadiness: () => ({ ready: true, missing: [] }),
}));

vi.mock("./form-proposal", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./form-proposal")>()),
  proposeFormForTurn: async () => null,
  suggestFormsForTurn: () => null,
}));

vi.mock("@/lib/forms/repository", () => ({ listTemplateSummaries: async () => [] }));
vi.mock("@/lib/ai/entity-facts", () => ({ resolveChatEntities: async () => ({ block: null, direct: null }) }));
vi.mock("@/lib/chat/person-memory-store", () => ({ recallPeople: async () => null }));
vi.mock("@/lib/forms/chat-form-records", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/forms/chat-form-records")>()),
  loadFormRecords: async () => null,
}));

vi.mock("@/lib/knowledge/providers/supabase", () => ({
  SupabaseKnowledgeProvider: class {
    readonly name = "test double";
    async match() {
      return [];
    }
    async fetchRoleGrounding() {
      return null;
    }
    async fetchNamedHandbook() {
      return { ok: false, reason: "none" };
    }
    async fetchOfficialPolicyManual(scopeId: string) {
      return tracked("manual", scopeId, () => {
        if (state.manualFails) throw new Error("manual read failed");
        return {
          ok: true,
          documentId: "doc-manual",
          documentTitle: "JBA Policy Manual",
          documentCategory: "policy",
          matchedBy: "tag",
          ownerConfirmed: true,
          chunks: [
            {
              chunkIndex: 0,
              chunkId: "chunk-attendance",
              locator: "p. 12",
              page: 12,
              content: "Attendance and Punctuality\nTeam members who arrive late more than three times in a month receive a written warning.",
              section: "Attendance and Punctuality",
            },
          ],
        };
      });
    }
  },
}));

vi.mock("./google-reviews-chat-read", () => ({
  loadGoogleReviewsChatBlock: async (input: { question: string }) =>
    tracked("reviews", input.question, () => {
      if (state.reviewsFail) throw new Error("reviews read failed");
      return /review/i.test(input.question) ? { text: "GOOGLE REVIEWS — MONTH TO DATE\n\nLee's Summit: 9 of 10", figures: true } : null;
    }),
}));

vi.mock("./chat-data-tools", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./chat-data-tools")>()),
  loadChatDataBlock: async (input: { question: string; reviewsHandled?: boolean; enabled: boolean }) =>
    tracked("data", input, () => ({ help: null, data: input.enabled ? `DATA BLOCK (reviews handled: ${String(input.reviewsHandled)})` : null })),
}));

vi.mock("./feedback-examples", () => ({
  loadFewShotBlock: async (question: string) => tracked("fewShot", question, () => `FEW-SHOT EXAMPLES for ${question.length} characters`),
}));

vi.mock("./long-context-claude", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./long-context-claude")>()),
  prepareLongContext: async (input: { history: readonly unknown[]; userId: string | null; conversationId: string | null }) =>
    tracked("longContext", { turns: input.history.length, userId: input.userId, conversationId: input.conversationId }, () => ({
      summary: `SUMMARY of ${input.history.length} turns`,
    })),
}));

vi.mock("./chat-memory-store", () => ({
  recallMemory: async (userId: string) =>
    tracked("recallMemory", userId, () => [{ kind: "store", key: "default", value: "Lee's Summit", sourceConversationId: null }]),
  rememberFact: async (fact: unknown) => tracked("rememberFact", fact, () => undefined),
}));

vi.mock("./call-claude", () => ({
  callClaude: async (input: Record<string, unknown>) => {
    state.claudeInput = input;
    return "Answer.";
  },
}));

const MANAGER = {
  role: "owner",
  scope: { level: "global", primaryAreaId: null, alsoCoversAreaIds: [] },
  subject: "user-owner",
  verified: true,
};

const LONG_HISTORY = Array.from({ length: 44 }, (_, index) => ({
  id: `m${index}`,
  role: index % 2 === 0 ? "user" : "assistant",
  content: index % 2 === 0 ? `Question ${index} about the schedule at Lee's Summit` : `Answer ${index}.`,
}));

/* Representative turns: each sets the loads it reaches. */
const TURNS: readonly { readonly name: string; readonly question: string; readonly history?: readonly unknown[] }[] = [
  { name: "a Google reviews question (reviews block, then the data block that reads it)", question: "How many google reviews do we have this month?" },
  { name: "an attendance question (the cited manual read)", question: "She was late four times this month, what does the policy say?" },
  { name: "a long conversation (the long-context summary)", question: "And what about the closing checklist?", history: LONG_HISTORY },
  { name: "a remember turn (the recalled memory writes)", question: "Remember that my store is Lee's Summit" },
  { name: "a plain question", question: "What is the dress code?" },
];

async function ask(question: string, history: readonly unknown[] = []) {
  const { answerQuestion } = await import("./server-ask");
  state.claudeInput = null;
  const response = await answerQuestion(
    {
      question,
      mode: "standard",
      history,
      scopeId: "bcs-core",
      conversationId: "conv-parallel",
      context: { userName: "Quill Varden", locationName: "Lee's Summit, MO", todayIso: "2026-11-29" },
    } as never,
    MANAGER as never,
  );
  // Read after the call: callClaude set it (a cast, since the assignment above narrowed it to null for the compiler).
  return { response, claudeInput: state.claudeInput as Record<string, unknown> | null };
}

async function run(parallel: boolean, question: string, history?: readonly unknown[]) {
  if (parallel) process.env.CHAT_PARALLEL_LOADS_ENABLED = "true";
  else delete process.env.CHAT_PARALLEL_LOADS_ENABLED;
  state.events = [];
  state.calls = [];
  state.inFlight = 0;
  state.maxInFlight = 0;
  const result = await ask(question, history);
  return { ...result, events: [...state.events], calls: [...state.calls], maxInFlight: state.maxInFlight };
}

beforeAll(async () => {
  await import("./server-ask");
}, 60_000);

beforeEach(() => {
  for (const name of FLAGS) delete process.env[name];
  for (const name of ["GOOGLE_REVIEWS_IN_CHAT_ENABLED", "CHAT_DATA_TOOLS_ENABLED", "LONG_CONTEXT_ENABLED", "CHAT_MEMORY_ENABLED", "POLICY_CITATION_ENABLED"]) {
    process.env[name] = "true";
  }
  state.delayMs = 15;
  state.reviewsFail = false;
  state.manualFails = false;
});

afterEach(() => {
  for (const name of FLAGS) delete process.env[name];
});

afterAll(() => {
  for (const name of FLAGS) {
    const value = SAVED[name];
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});

describe("CHAT_PARALLEL_LOADS: the flag changes timing only", () => {
  it.each(TURNS)("$name: the model's input and the reply are byte-for-byte the same off and on", async ({ question, history }) => {
    const off = await run(false, question, history);
    const on = await run(true, question, history);
    expect(off.claudeInput).not.toBeNull();
    expect(JSON.stringify(on.claudeInput)).toBe(JSON.stringify(off.claudeInput));
    expect(JSON.stringify(on.response)).toBe(JSON.stringify(off.response));
    // The same loads, with the same inputs, each called once.
    expect([...on.calls].sort()).toEqual([...off.calls].sort());
  });

  it("the turns reach every load (so the comparison above covers each one)", async () => {
    const reached = new Set<string>();
    for (const { question, history } of TURNS) {
      for (const call of (await run(true, question, history)).calls) reached.add(call.split(" ")[0]!);
    }
    expect([...reached].sort()).toEqual(["data", "fewShot", "longContext", "manual", "recallMemory", "rememberFact", "reviews"]);
    const reviews = await run(false, TURNS[0]!.question);
    expect(reviews.claudeInput?.reportData).toContain("GOOGLE REVIEWS — MONTH TO DATE");
    expect(reviews.claudeInput?.reportData).toContain("DATA BLOCK (reviews handled: true)");
  });
});

describe("CHAT_PARALLEL_LOADS: the loads now overlap", () => {
  it("off: one load at a time, each starting after the one before ended", async () => {
    const off = await run(false, TURNS[1]!.question, LONG_HISTORY);
    expect(off.maxInFlight).toBe(1);
    for (let index = 0; index < off.events.length; index += 2) {
      expect(off.events[index]).toMatch(/^start /);
      expect(off.events[index + 1]).toBe(off.events[index]!.replace("start", "end"));
    }
  });

  it("on: the reviews, few-shot and manual reads start together, before any of them ends", async () => {
    const on = await run(true, "How many google reviews do we have this month? She was late four times, what does the policy say?");
    const firstEnd = on.events.findIndex((event) => event.startsWith("end "));
    expect(on.events.slice(0, firstEnd).sort()).toEqual(["start fewShot", "start manual", "start reviews"]);
    expect(on.maxInFlight).toBeGreaterThanOrEqual(3);
    // The data block reads the reviews result, so it still starts after the reviews read ends.
    expect(on.events.indexOf("start data")).toBeGreaterThan(on.events.indexOf("end reviews"));
  });
});

describe("CHAT_PARALLEL_LOADS: errors are handled as before", () => {
  it("a failing reviews read fails the turn with the same error, and neither load that writes runs", async () => {
    state.reviewsFail = true;
    const question = "Remember that my store is Lee's Summit and how many google reviews do we have?";
    const failed = async (parallel: boolean) => {
      const outcome = await run(parallel, question, LONG_HISTORY).then(
        () => "answered",
        (error: unknown) => String(error),
      );
      return { outcome, calls: [...state.calls].map((call) => call.split(" ")[0]) };
    };
    const off = await failed(false);
    const on = await failed(true);
    expect(off.outcome).toContain("reviews read failed");
    expect(on.outcome).toBe(off.outcome);
    for (const result of [off, on]) {
      expect(result.calls).not.toContain("rememberFact");
      expect(result.calls).not.toContain("recallMemory");
      expect(result.calls).not.toContain("longContext");
    }
  });

  it("a failing manual read does not hide the reviews block: the same answer as with the flag off", async () => {
    state.manualFails = true;
    const question = "How many google reviews do we have this month? She was late four times, what does the policy say?";
    const off = await run(false, question);
    const on = await run(true, question);
    expect(on.claudeInput?.reportData).toContain("GOOGLE REVIEWS — MONTH TO DATE");
    expect(JSON.stringify(on.claudeInput)).toBe(JSON.stringify(off.claudeInput));
    expect(JSON.stringify(on.response)).toBe(JSON.stringify(off.response));
  });
});
