import { afterEach, describe, expect, it, vi } from "vitest";

import { modelRetryEnabled } from "@/lib/config/chat-quality-flags";

import { Anthropic, __setAnthropicClient } from "./anthropic";
import { callClaude } from "./call-claude";
import { AiError } from "./errors";
import { MODEL_BUSY_MESSAGE, MODEL_MAX_RETRIES, MODEL_TIMEOUT_MS, modelBusyError, modelRequestOptions, modelUnavailable } from "./model-retry";

/**
 * MODEL_RETRY_ENABLED (port from the sibling app, the owner, 29 Nov 2026): an overloaded model says the assistant is
 * busy and to send it again, in call-claude's path and the agent loop (`nov29-agent-loop-model-busy-cases.ts`). Off,
 * every failure keeps today's line.
 */

const GENERIC = "Bubbles could not reach the language model. No answer was generated.";
const saved = process.env.MODEL_RETRY_ENABLED;

afterEach(() => {
  if (saved === undefined) delete process.env.MODEL_RETRY_ENABLED;
  else process.env.MODEL_RETRY_ENABLED = saved;
  __setAnthropicClient(null);
});

function failWith(status: number, type: string) {
  const error = Anthropic.APIError.generate(status, { type: "error", error: { type, message: type } }, type, new Headers({ "request-id": "req_test_1" }));
  const calls: unknown[] = [];
  __setAnthropicClient({ messages: { create: async (_params: unknown, options: unknown) => { calls.push(options); throw error; } } } as never);
  return calls;
}

async function callFailure(): Promise<AiError> {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    await callClaude({ system: "s", grounding: "g", history: [], question: "q", maxTokens: 64 });
    throw new Error("callClaude resolved");
  } catch (error) {
    return error as AiError;
  } finally {
    log.mockRestore();
  }
}

describe("model timeout and overloaded fallback stay behind MODEL_RETRY_ENABLED", () => {
  it("off: no request options and the existing failure text, even for a 529", () => {
    delete process.env.MODEL_RETRY_ENABLED;
    expect(modelRetryEnabled()).toBe(false);
    expect(modelRequestOptions()).toBeUndefined();
    expect(modelBusyError({ status: 529 })).toBeNull();
    const error = modelUnavailable({ status: 529 });
    expect(error.message).toBe(GENERIC);
    expect(error.status).toBe(502);
  });

  it("on: two retries and the brand's busy message on 529 or overloaded_error; any other failure unchanged", () => {
    process.env.MODEL_RETRY_ENABLED = "on";
    expect(MODEL_TIMEOUT_MS).toBe(45_000);
    expect(MODEL_MAX_RETRIES).toBe(2);
    expect(modelRequestOptions()).toEqual({ timeout: 45_000, maxRetries: 2 });
    expect(MODEL_BUSY_MESSAGE).toBe("Bubbles is busy right now and could not finish that answer. Please send it again in a moment.");
    const busy = modelUnavailable({ status: 529 });
    expect(busy).toMatchObject({ code: "model_failed", message: MODEL_BUSY_MESSAGE, status: 503 });
    expect(modelUnavailable({ error: { type: "overloaded_error" } }).message).toBe(MODEL_BUSY_MESSAGE);
    expect(modelUnavailable({ statusCode: 529 }).message).toBe(MODEL_BUSY_MESSAGE);
    expect(modelUnavailable({ status: 500 }).message).toBe(GENERIC);
  });
});

describe("call-claude's answer path (MODEL_RETRY_ENABLED)", () => {
  it("off: an overloaded 529 keeps the generic line", async () => {
    delete process.env.MODEL_RETRY_ENABLED;
    failWith(529, "overloaded_error");
    const error = await callFailure();
    expect(error).toMatchObject({ code: "model_failed", message: GENERIC, status: 502 });
  });

  it("on: an overloaded 529 says Bubbles is busy, with the flag's retry count; a 400 keeps the generic line", async () => {
    process.env.MODEL_RETRY_ENABLED = "true";
    const calls = failWith(529, "overloaded_error");
    const error = await callFailure();
    expect(error).toMatchObject({ code: "model_failed", message: MODEL_BUSY_MESSAGE, status: 503 });
    expect(calls.at(-1)).toMatchObject({ maxRetries: MODEL_MAX_RETRIES });
    failWith(400, "invalid_request_error");
    expect((await callFailure()).message).toBe(GENERIC);
  });
});
