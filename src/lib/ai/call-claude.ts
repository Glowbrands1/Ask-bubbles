import "server-only";

import type { TextBlockParam } from "@anthropic-ai/sdk/resources/messages";

import { ACTIVE_BRAND } from "@/lib/brand";
import { chatTraceEnabled, fullManualContextEnabled, promptCacheEnabled } from "@/lib/config/chat-quality-flags";
import { helperTimeoutMs, mainAnswerTimeoutMs, mainAnswerTotalMs, streamGapTimeoutMs } from "@/lib/config/ai-timeouts";
import { CLAUDE_EFFORT, CLAUDE_MODEL } from "@/lib/config/models";
import { MissingConfigurationError } from "@/lib/config/server-env";

import { Anthropic, getAnthropicClient } from "./anthropic";
import { AiError } from "./errors";
import { selectLongContext } from "./long-context";
import { noteModelCall } from "./model-failure";
import { modelRequestOptions, modelUnavailable } from "./model-retry";
import { splitSystemPrompt } from "./prompts";
import { isAiTimeLimitError, logAiFailure, withAiTimeLimit, withStreamTimeLimit, type StreamWatch, type TimedCallOptions } from "./time-limit";
import { withTruncationRetry } from "./truncation";

/**
 * ============================================================================
 * THE ONE PLACE THIS APPLICATION TALKS TO CLAUDE
 * ============================================================================
 *
 * Extracted from `server-ask.ts` unchanged so a second caller — the Sales
 * Totals report analyser — can reuse it instead of standing up a parallel
 * Anthropic configuration. That duplication is the thing being prevented here:
 * two call sites would mean two model ids, two effort settings, and two chances
 * to get the error handling wrong.
 *
 * `import "server-only"` is what keeps ANTHROPIC_API_KEY out of the browser: a
 * client component importing this file fails the build rather than shipping a
 * key. The key is never read here at all — `getAnthropicClient()` owns it.
 *
 * THE ERROR CONTRACT MATTERS AS MUCH AS THE HAPPY PATH. The SDK's error can
 * echo the request back, and the request carries whatever the caller put in the
 * grounding block — retrieved policy text, or report figures. So no SDK error
 * is ever rethrown or interpolated into a message. What escapes this function
 * is an `AiError` with wording written here, and nothing else.
 */

/** A prior conversation turn. Structural, so callers need not build ChatMessages. */
export interface ClaudeTurn {
  readonly role: string;
  readonly content: string;
}

export interface CallClaudeInput {
  readonly system: string;
  /**
   * Context prepended to the current turn. Rebuilt per question by the caller,
   * so it is appended to this turn rather than carried in history.
   */
  readonly grounding: string;
  /**
   * A SECOND context block, for report figures, or null when this turn has
   * none.
   *
   * Separate from `grounding` rather than concatenated into it by the caller,
   * because the two blocks are cited differently and the system prompt states
   * different rules for each: a knowledge chunk is cited by a server-assigned
   * marker, a report figure by its reporting period. Concatenating them here
   * would leave one caller deciding the order of blocks whose rules another
   * file wrote.
   */
  readonly reportData?: string | null;
  /**
   * A THIRD context block, for CURRENT EMPLOYEE-LEVEL figures, or null.
   *
   * Separate again, and for the same reason the report block is separate: these
   * are measurements about NAMED PEOPLE. They take no source marker, they are
   * not policy, and they are not the location-level briefing either — a location's
   * conversion rate is not an employee's. Four sources, four citation rules,
   * and merging any two is how a coaching guideline starts being quoted back as
   * somebody's measured result.
   */
  /**
   * A FOURTH context block: the FORMS LIBRARY, or null.
   *
   * Separate for the same reason as the others, and the reason is sharpest
   * here. These are not documents to cite and not figures to read — they are
   * the templates that exist, which is a question of RECORD rather than of
   * evidence. A form named outside this block does not exist, and the system
   * prompt says so; folding the list into the knowledge block would make a
   * template name look like something retrieved and therefore citable.
   */
  readonly formsLibrary?: string | null;
  /**
   * A FIFTH block: VERIFIED RECORDS — the registered store and the Woven
   * employee facts the question touches. A record, not evidence: it takes no
   * source marker, and it is the only place a job title, store assignment or
   * employment status may come from.
   */
  readonly verifiedRecords?: string | null;
  /**
   * A SIXTH block: what this manager told the assistant before about the
   * people this conversation names, or null.
   *
   * Separate because it is a different kind of statement again — the
   * manager's own earlier account, not a document, a figure or a record — and
   * the system prompt says how it may be used. See `chat/person-memory.ts`.
   */
  readonly personMemory?: string | null;
  /**
   * A SEVENTH block: FORMS ON FILE, read from the Forms Register under the
   * caller's own forms visibility, or null. Records that exist about named
   * people — not templates, not evidence, and not the manager's own earlier
   * account — so it travels apart from the forms library it would otherwise be
   * confused with. See `forms/chat-form-records.ts`.
   */
  readonly formRecords?: string | null;
  readonly history: readonly ClaudeTurn[];
  /**
   * "budget" keeps the newest messages that fit in a token budget, up to 40.
   * Omitted, the last 10 non-empty messages are sent.
   */
  readonly historyPolicy?: "budget";
  /** Summary of turns outside that budget. Used only when historyPolicy is "budget". */
  readonly priorSummary?: string | null;
  readonly question: string;
  /**
   * The files attached to this question, as Messages API blocks (`lib/chat/attachments.server.ts`), put ahead of the
   * turn's text. Absent: the message is exactly as before.
   */
  readonly attachments?: readonly import("@/lib/chat/attachments.server").AnthropicAttachmentBlock[];
  readonly maxTokens: number;
  /**
   * A stable block placed after the instructions and before the per-turn
   * tail, with its own cache breakpoint. The full policy manual uses this
   * so a later policy question can read it back instead of sending it again.
   */
  readonly cachedContext?: string | null;
  /**
   * FORM_EDIT_TOOL_IN_STREAM_ENABLED (Step 3): the one tool this call is
   * offered while a draft form is open (`tool_choice: auto`), and its DATA
   * block — the open form as JSON and the scoped staff — sent just before the
   * question. A tool call is handed to `onToolUse` once; the call is not
   * continued (no tool result goes back), and its text may then be empty.
   * Absent, the request is exactly as before.
   */
  readonly formEditTool?: {
    readonly tool: { readonly name: string; readonly description: string; readonly input_schema: { readonly type: "object" } & Record<string, unknown> };
    readonly data: string;
    readonly onToolUse: (input: unknown) => void;
  } | null;
  /**
   * CHAT_GLOSSARY_ENABLED: the approved abbreviation table (`ai/glossary.ts`),
   * one more context block just before the question. Absent, the request is
   * exactly as before.
   */
  readonly glossary?: string | null;
  /**
   * The call's name in the time-limit and failure log lines. Omitted, "main_answer".
   * The limits are the streamed answer's (45 s to the first token, 30 s gaps, 110 s in all) whatever the name.
   */
  readonly callName?: string;
}

/**
 * The answering path's system value. A prompt with a dynamic tail sends the
 * instruction block first, with an ephemeral cache breakpoint, and the tail
 * after it with no breakpoint. Any other system string is sent as-is.
 */
/**
 * Cache off: the listener sentence returns to the opening line. Anything
 * after that sentence in the tail — forms on file, memory, a pinned source,
 * a retrieval — stays after the instruction, which is also where the cached
 * call sends it. Splicing the whole tail into the opening would put a
 * different employee's records in front of the rules.
 */
export function uncachedSystemPrompt(staticBlock: string, dynamicTail: string): string {
  const splitAt = dynamicTail.indexOf("\n");
  const listener = splitAt < 0 ? dynamicTail : dynamicTail.slice(0, splitAt);
  const remainder = splitAt < 0 ? "" : dynamicTail.slice(splitAt);
  const breakAt = staticBlock.indexOf("\n");
  if (breakAt < 0) return `${staticBlock} ${listener}${remainder}`;
  return `${staticBlock.slice(0, breakAt)} ${listener}${staticBlock.slice(breakAt)}${remainder}`;
}

export function claudeSystemPayload(system: string, cachedContext?: string | null): string | TextBlockParam[] {
  const manual = cachedContext?.trim() ?? "";
  const parts = splitSystemPrompt(system);
  if (!manual) {
    if (!parts) return system;
    if (!promptCacheEnabled()) {
      return uncachedSystemPrompt(parts.staticBlock, parts.dynamicTail);
    }
    const blocks: TextBlockParam[] = [
      { type: "text", text: parts.staticBlock, cache_control: { type: "ephemeral" } },
    ];
    if (parts.dynamicTail.length > 0) blocks.push({ type: "text", text: parts.dynamicTail });
    return blocks;
  }

  const cachedManual: TextBlockParam = { type: "text", text: manual, cache_control: { type: "ephemeral" } };
  if (!parts) {
    return [
      { type: "text", text: system },
      cachedManual,
    ];
  }
  if (!promptCacheEnabled()) {
    return [
      { type: "text", text: uncachedSystemPrompt(parts.staticBlock, parts.dynamicTail) },
      cachedManual,
    ];
  }
  const blocks: TextBlockParam[] = [
    { type: "text", text: parts.staticBlock, cache_control: { type: "ephemeral" } },
    cachedManual,
  ];
  if (parts.dynamicTail.length > 0) blocks.push({ type: "text", text: parts.dynamicTail });
  return blocks;
}

/** The attached files ahead of the turn's text (documents before the question); no files, the content as it was. */
export function withAttachmentBlocks<T extends { type: "text"; text: string }>(
  content: string | T[],
  files: CallClaudeInput["attachments"],
): string | (T | NonNullable<CallClaudeInput["attachments"]>[number])[] {
  if (!files || files.length === 0) return content;
  return [...files, ...(typeof content === "string" ? [{ type: "text" as const, text: content } as T] : content)];
}

export async function callClaude(input: CallClaudeInput): Promise<string> {
  const client = getAnthropicClient();

  // Prior turns, trimmed. The grounding block is rebuilt per question, so it is
  // appended to the current turn rather than carried in history. The last 10
  // is the cost and latency cap. A budget window is used only when the caller
  // asks for it.
  const nonempty = input.history.filter((message) => message.content.trim().length > 0);
  const bounded = input.historyPolicy === "budget" ? selectLongContext(nonempty).kept : nonempty.slice(-10);
  const history = bounded.map((message) => ({
    role: message.role === "assistant" ? ("assistant" as const) : ("user" as const),
    content: message.content,
  }));
  if (input.historyPolicy === "budget" && input.priorSummary?.trim()) {
    const note = `Earlier in this conversation:\n${input.priorSummary.trim()}`;
    if (history.length === 0 || history[0]!.role === "assistant") {
      history.unshift({ role: "user", content: note });
    } else {
      history[0] = { role: "user", content: `${note}\n\n${history[0]!.content}` };
    }
  }

  // The API requires the first message to be a user turn.
  while (history.length > 0 && history[0]!.role === "assistant") history.shift();

  const started = Date.now();
  const callName = input.callName ?? "main_answer";
  try {
    /*
     * AI TIME LIMITS (QA, 14 Nov 2026; ported from the sibling app): 45 s for
     * the first token, then 30 s between chunks, 110 s in all (both truncation
     * attempts and the SDK's retries included; the total is also cut to end
     * before the route's maxDuration, `ai-route.ts`). A long answer that keeps
     * streaming is never cut. The SDK's retry count (2) is kept. An answer that
     * is not streamed (the create path, with the streaming flags off) has no
     * first token to wait for: only its total limits it. See `time-limit.ts`.
     * With MODEL_RETRY_ENABLED on its retry count is kept; off, the SDK's (2).
     */
    const flagged = modelRequestOptions();
    const limits = { firstTokenMs: mainAnswerTimeoutMs(), gapMs: streamGapTimeoutMs(), totalMs: mainAnswerTotalMs() };
    const response = await withStreamTimeLimit(callName, limits, async (timed: TimedCallOptions, watch: StreamWatch) => {
      let attempts = 0;
      return withTruncationRetry(
        input.maxTokens,
        async (maxTokens) => {
          const attemptStarted = Date.now();
          attempts += 1;
          const params = {
            model: CLAUDE_MODEL,
            max_tokens: maxTokens,
            thinking: { type: "adaptive" as const },
            output_config: { effort: CLAUDE_EFFORT },
            system: claudeSystemPayload(input.system, input.cachedContext),
            messages: [
              ...history,
              {
                role: "user" as const,
                // Every context block and then the question, in that order: the
                // question last is what keeps a long briefing from burying it.
                // Attached files go ahead of it all (documents before the question).
                content: withAttachmentBlocks([
                  input.grounding,
                  ...(input.reportData ? [input.reportData] : []),
                  ...(input.personMemory ? [input.personMemory] : []),
                  ...(input.formsLibrary ? [input.formsLibrary] : []),
                  ...(input.verifiedRecords ? [input.verifiedRecords] : []),
                  ...(input.formRecords ? [input.formRecords] : []),
                  ...(input.formEditTool ? [input.formEditTool.data] : []),
                  ...(input.glossary ? [input.glossary] : []),
                  `QUESTION\n\n${input.question}`,
                ].join("\n\n"), input.attachments),
              },
            ],
            ...(input.formEditTool
              ? {
                  tools: [{ ...input.formEditTool.tool, input_schema: { ...input.formEditTool.tool.input_schema } }],
                  tool_choice: { type: "auto" as const },
                }
              : {}),
          };
          // The live client always has messages.stream. Streaming with the
          // flags off would change production on merge, so stream only when a
          // flag that reads the stream is on. A double with no stream stays
          // on create either way, and firstTokenMs stays null on create.
          const useStream =
            (chatTraceEnabled() || promptCacheEnabled() || fullManualContextEnabled()) &&
            typeof client.messages.stream === "function";
          if (!useStream) {
            // Not streamed: no first-token or gap limit, only the total (the SDK's own timeout is that total too).
            watch.idle();
            const created = await client.messages.create(params, { signal: timed.signal, timeout: limits.totalMs, maxRetries: flagged?.maxRetries ?? timed.maxRetries });
            return Object.assign(created, { firstTokenMs: null as number | null });
          }
          // A truncation retry waits for its own first token again.
          if (attempts > 1) watch.attempt();
          let firstTokenMs: number | null = null;
          // The SDK's own timeout only covers the wait for the response headers: the first-token limit.
          const running = client.messages.stream(params, { signal: timed.signal, timeout: timed.timeout, maxRetries: flagged?.maxRetries ?? timed.maxRetries });
          running.on("text", () => {
            if (firstTokenMs === null) {
              firstTokenMs = Date.now() - attemptStarted;
              watch.firstToken();
            } else {
              watch.chunk();
            }
          });
          // AI TIME LIMITS: every stream event resets the gap limit once the answer has begun; a tool call's block is its first token.
          running.on("streamEvent", (event) => {
            watch.chunk();
            if (event.type === "content_block_start" && event.content_block.type === "tool_use") watch.firstToken();
          });
          // FORM_EDIT_TOOL_IN_STREAM_ENABLED: a tool call's input arrives as input_json_delta; kept per block.
          const toolJson = new Map<number, string>();
          if (input.formEditTool) {
            running.on("streamEvent", (event) => {
              if (event.type === "content_block_delta" && event.delta.type === "input_json_delta") {
                toolJson.set(event.index, (toolJson.get(event.index) ?? "") + event.delta.partial_json);
              }
            });
          }
          const streamed = await running.finalMessage();
          return Object.assign(streamed, { firstTokenMs, ...(input.formEditTool ? { toolJson } : {}) });
        },
        `${ACTIVE_BRAND.assistantName} ran out of room before finishing that answer, so it was not shown. Try asking for less at once, or split the question into parts.`,
      );
    });

    const noted = {
      model: CLAUDE_MODEL,
      maxTokens: input.maxTokens,
      stopReason: response.stop_reason ?? null,
      latencyMs: Date.now() - started,
      firstTokenMs: response.firstTokenMs,
      usage: response.usage,
    };
    if (response.stop_reason === "refusal") {
      noteModelCall({ ...noted, subtype: "refused" });
      logAiFailure(callName, noted.latencyMs, "refused");
      throw new AiError(
        "refused",
        `${ACTIVE_BRAND.assistantName} could not answer that question. Try rephrasing it, or ask a manager directly.`,
        422,
      );
    }

    const text = response.content
      .filter((block): block is Extract<typeof block, { type: "text" }> => block.type === "text")
      .map((block) => block.text)
      .join("\n")
      .trim();

    /* FORM_EDIT_TOOL_IN_STREAM_ENABLED: the offered tool's call, if the model made one. Its text may be empty. */
    const toolCalled = input.formEditTool ? handToolUse(response, input.formEditTool) : false;
    if (toolCalled) {
      noteModelCall(noted);
      return text;
    }

    if (!text) {
      noteModelCall({ ...noted, subtype: "empty_answer" });
      logAiFailure(callName, noted.latencyMs, "empty_answer");
      throw new AiError("model_failed", `${ACTIVE_BRAND.assistantName} returned an empty answer.`, 502);
    }

    noteModelCall(noted);
    return text;
  } catch (error) {
    /* AI TIME LIMITS: a timeout is on the trace as one; `withStreamTimeLimit` already wrote its log line. */
    if (isAiTimeLimitError(error)) {
      noteModelCall({
        model: CLAUDE_MODEL,
        maxTokens: input.maxTokens,
        stopReason: null,
        latencyMs: Date.now() - started,
        firstTokenMs: null,
        usage: null,
        subtype: "timeout",
      });
      throw error;
    }
    if (error instanceof AiError) {
      // A truncation or another AiError raised inside the call: on the server log too (status and code only).
      if (error.code === "truncated") logAiFailure(callName, Date.now() - started, error);
      throw error;
    }
    if (error instanceof MissingConfigurationError) {
      throw new AiError("not_configured", error.message, 503, error.missing);
    }
    /* AI TIME LIMITS: a main-call failure goes to the server log with its route and call (status and type only). */
    logAiFailure(callName, Date.now() - started, error);
    // The SDK error can echo the request, which carries confidential grounding
    // text. Only the class name is kept — never the body. The class, status,
    // and subtype are recorded for the trace before this object is discarded.
    noteModelCall({
      model: CLAUDE_MODEL,
      maxTokens: input.maxTokens,
      stopReason: null,
      latencyMs: Date.now() - started,
      usage: null,
      error,
    });
    logAnthropicFailure(error);
    if (error instanceof Anthropic.APIError && rejectsConfiguration(error.status)) {
      throw new AiError(
        "not_configured",
        `${ACTIVE_BRAND.assistantName} could not reach the language model: Anthropic rejected this deployment's API key or model (HTTP ${error.status}). An administrator needs to check the Anthropic settings. No answer was generated.`,
        503,
      );
    }
    // MODEL_RETRY_ENABLED: an overloaded model says it is busy and to send it again; any other failure, as before.
    throw modelUnavailable(error);
  }
}

/**
 * The offered tool's first `tool_use` block, handed to `onToolUse`. Its input
 * is the block's own (the SDK's parse); when that is empty and the stream
 * carried the block's input_json_delta, the deltas are read instead. True
 * when a call was handed over.
 */
function handToolUse(
  response: { readonly content: readonly { readonly type: string }[]; readonly toolJson?: ReadonlyMap<number, string> },
  offered: NonNullable<CallClaudeInput["formEditTool"]>,
): boolean {
  for (const [index, block] of response.content.entries()) {
    if (block.type !== "tool_use") continue;
    const use = block as { readonly name?: unknown; readonly input?: unknown };
    if (use.name !== offered.tool.name) continue;
    let toolInput = use.input;
    const empty = toolInput === null || toolInput === undefined || (typeof toolInput === "object" && Object.keys(toolInput).length === 0);
    const streamed = response.toolJson?.get(index);
    if (empty && streamed) {
      try {
        toolInput = JSON.parse(streamed);
      } catch {
        toolInput = null;
      }
    }
    offered.onToolUse(toolInput);
    return true;
  }
  return false;
}

/**
 * A REJECTION THAT ASKING AGAIN CANNOT FIX: the key is invalid (401), the key
 * may not use this model (403), or the model id does not exist (404). Reported
 * as configuration, so the manager is not told to "try again in a moment" about
 * a deployment setting.
 */
function rejectsConfiguration(status: number | undefined): boolean {
  return status === 401 || status === 403 || status === 404;
}

/**
 * ONE LINE AN OPERATOR CAN ACT ON, AND NOTHING FROM THE REQUEST.
 *
 * Every failure used to be discarded here, so a deployment whose key or model
 * Anthropic refused answered "could not produce an answer" with no trace in any
 * log. Logged: the HTTP status, Anthropic's error type and request id, and the
 * configured model and effort (JSON-quoted, so stray whitespace in an override
 * shows). Never the SDK message or body, which can echo grounding text.
 */
/**
 * One forced tool call. Used by the flagged form reader and the flagged
 * query rewrite. The answering path stays on `callClaude`. A failure here
 * uses the same wording and never echoes the request.
 */
export async function callClaudeTool(input: {
  readonly model: string;
  readonly system: string;
  readonly messages: readonly { role: "user" | "assistant"; content: string }[];
  readonly tool: {
    readonly name: string;
    readonly description: string;
    readonly input_schema: {
      readonly type: "object";
      readonly properties?: unknown;
      readonly required?: readonly string[];
      readonly additionalProperties?: boolean;
    };
  };
  readonly maxTokens: number;
  /** The call's name in the time-limit and failure log lines. Omitted, the tool's name. */
  readonly callName?: string;
}): Promise<unknown> {
  const detailed = await callClaudeToolDetailed(input);
  return detailed.input;
}

/** The tool payload plus the usage the form extraction records on chat_traces. */
export async function callClaudeToolDetailed(input: {
  readonly model: string;
  readonly system: string;
  readonly messages: readonly { role: "user" | "assistant"; content: string }[];
  readonly tool: {
    readonly name: string;
    readonly description: string;
    readonly input_schema: {
      readonly type: "object";
      readonly properties?: unknown;
      readonly required?: readonly string[];
      readonly additionalProperties?: boolean;
    };
  };
  readonly maxTokens: number;
  /** The call's name in the time-limit and failure log lines. Omitted, the tool's name. */
  readonly callName?: string;
}): Promise<{ input: unknown; inputTokens: number | null; outputTokens: number | null }> {
  const client = getAnthropicClient();
  const messages = input.messages.filter((message) => message.content.trim() !== "");
  const callName = input.callName ?? input.tool.name;
  const started = Date.now();
  try {
    /*
     * AI TIME LIMITS (QA, 14 Nov 2026; ported from the sibling app): a helper
     * call ends by the helper limit (30 s), the SDK's retries (2) included.
     * With MODEL_RETRY_ENABLED on its retry count is kept; off, the SDK's (2).
     */
    const flagged = modelRequestOptions();
    const response = await withAiTimeLimit(callName, helperTimeoutMs(), (timed) => client.messages.create({
      model: input.model,
      max_tokens: input.maxTokens,
      system: input.system,
      tools: [
        {
          name: input.tool.name,
          description: input.tool.description,
          input_schema: {
            type: "object",
            properties: (input.tool.input_schema.properties ?? {}) as Record<string, unknown>,
            required: input.tool.input_schema.required ? [...input.tool.input_schema.required] : undefined,
            additionalProperties: input.tool.input_schema.additionalProperties,
          },
        },
      ],
      tool_choice: { type: "tool", name: input.tool.name },
      messages: messages.map((message) => ({ role: message.role, content: message.content })),
    }, { signal: timed.signal, timeout: timed.timeout, maxRetries: flagged?.maxRetries ?? timed.maxRetries }));
    const block = response.content.find((item) => item.type === "tool_use");
    if (!block || block.type !== "tool_use") {
      throw new AiError(
        "model_failed",
        `${ACTIVE_BRAND.assistantName} could not reach the language model. No answer was generated.`,
        502,
      );
    }
    const usage = response.usage as { input_tokens?: unknown; output_tokens?: unknown } | undefined;
    return {
      input: block.input,
      inputTokens: typeof usage?.input_tokens === "number" ? usage.input_tokens : null,
      outputTokens: typeof usage?.output_tokens === "number" ? usage.output_tokens : null,
    };
  } catch (error) {
    if (error instanceof AiError) {
      // A timeout already wrote its line; any other AiError (no tool call came back) is logged here.
      if (!isAiTimeLimitError(error)) logAiFailure(callName, Date.now() - started, error);
      throw error;
    }
    if (error instanceof MissingConfigurationError) throw error;
    /* AI TIME LIMITS: a helper's failure is on the server log, even where its caller falls back quietly. */
    logAiFailure(callName, Date.now() - started, error);
    throw modelUnavailable(error);
  }
}

function logAnthropicFailure(error: unknown): void {
  const detail =
    error instanceof Anthropic.APIError
      ? `status=${error.status ?? "none"} type=${error.type ?? "unknown"} request_id=${error.requestID ?? "none"}`
      : `class=${error instanceof Error ? error.name : typeof error}`;
  console.error(
    `[callClaude] Anthropic request failed: ${detail} model=${JSON.stringify(CLAUDE_MODEL)} effort=${JSON.stringify(CLAUDE_EFFORT)}`,
  );
}

/**
 * AI_READS_CODE_CHECKS_ENABLED: `callClaudeTool` with a hard time limit and
 * the token usage, for a caller that falls back to its own readers when the
 * model is slow (ported from the sibling app, same contract). No retry: a
 * retry would outlive the limit. Nothing from the SDK escapes.
 */
export async function callClaudeToolTimed(input: Parameters<typeof callClaudeTool>[0] & { readonly timeoutMs: number }): Promise<{
  readonly input: unknown;
  readonly usage: { readonly inputTokens: number; readonly outputTokens: number; readonly cacheReadTokens: number; readonly cacheWriteTokens: number };
}> {
  const client = getAnthropicClient();
  const messages = input.messages.filter((message) => message.content.trim() !== "");
  try {
    /* AI TIME LIMITS (QA, 14 Nov 2026): the reader's own limit, now enforced on the whole call (`time-limit.ts`), still no retry. */
    const response = await withAiTimeLimit(input.callName ?? "reader", input.timeoutMs, (timed) => client.messages.create(
      {
        model: input.model,
        max_tokens: input.maxTokens,
        system: input.system,
        tools: [
          {
            name: input.tool.name,
            description: input.tool.description,
            input_schema: {
              type: "object" as const,
              properties: (input.tool.input_schema.properties ?? {}) as Record<string, unknown>,
              required: input.tool.input_schema.required ? [...input.tool.input_schema.required] : undefined,
              additionalProperties: input.tool.input_schema.additionalProperties,
            },
          },
        ],
        tool_choice: { type: "tool" as const, name: input.tool.name },
        messages: messages.map((message) => ({ role: message.role, content: message.content })),
      },
      { signal: timed.signal, timeout: input.timeoutMs, maxRetries: 0 },
    ), { maxRetries: 0 });
    const block = response.content.find((item) => item.type === "tool_use");
    if (!block || block.type !== "tool_use") {
      throw new AiError("model_failed", `${ACTIVE_BRAND.assistantName} could not reach the language model. No answer was generated.`, 502);
    }
    const usage = response.usage as
      | { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null }
      | undefined;
    return {
      input: block.input,
      usage: {
        inputTokens: usage?.input_tokens ?? 0,
        outputTokens: usage?.output_tokens ?? 0,
        cacheReadTokens: usage?.cache_read_input_tokens ?? 0,
        cacheWriteTokens: usage?.cache_creation_input_tokens ?? 0,
      },
    };
  } catch (error) {
    if (error instanceof AiError) throw error;
    if (error instanceof MissingConfigurationError) throw error;
    // The reader falls back to today's readers; this says why (status and type only, never the request).
    console.warn(`ai.reader: the model call failed (${describeCallError(error)}); the turn runs on today's readers`);
    throw modelUnavailable(error);
  }
}

function describeCallError(error: unknown): string {
  const record = (error && typeof error === "object" ? error : {}) as { status?: unknown; name?: unknown; error?: { type?: unknown } };
  const parts = [typeof record.status === "number" ? `HTTP ${record.status}` : null, typeof record.error?.type === "string" ? record.error.type : typeof record.name === "string" ? record.name : null];
  return parts.filter(Boolean).join(" ") || "unknown error";
}
