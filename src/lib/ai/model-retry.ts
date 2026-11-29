import { ACTIVE_BRAND } from "@/lib/brand";
import { modelRetryEnabled } from "@/lib/config/chat-quality-flags";

import { isOverloadedError } from "./ai-error-facts";
import { AiError } from "./errors";

/**
 * Two retries and a plain overloaded message (MODEL_RETRY_ENABLED; port from the sibling app, 29 Nov 2026).
 *
 * Off, the caller keeps the time limit's own retry count, and a failure keeps today's wording.
 */

export const MODEL_TIMEOUT_MS = 45_000;
export const MODEL_MAX_RETRIES = 2;

export const MODEL_BUSY_MESSAGE = `${ACTIVE_BRAND.assistantName} is busy right now and could not finish that answer. Please send it again in a moment.`;

/** The answer's generic failure line, as before this flag. */
export const MODEL_FAILED_MESSAGE = `${ACTIVE_BRAND.assistantName} could not reach the language model. No answer was generated.`;

export function modelRequestOptions(): { timeout: number; maxRetries: number } | undefined {
  if (!modelRetryEnabled()) return undefined;
  return { timeout: MODEL_TIMEOUT_MS, maxRetries: MODEL_MAX_RETRIES };
}

/**
 * The busy error, when the flag is on and the API said it is overloaded; else null, so the caller keeps its own
 * failure line. Shared by call-claude's path (`modelUnavailable`) and the agent loop, which every manager uses.
 */
export function modelBusyError(error: unknown): AiError | null {
  return modelRetryEnabled() && isOverloadedError(error) ? new AiError("model_failed", MODEL_BUSY_MESSAGE, 503) : null;
}

export function modelUnavailable(error: unknown): AiError {
  return modelBusyError(error) ?? new AiError("model_failed", MODEL_FAILED_MESSAGE, 502);
}
