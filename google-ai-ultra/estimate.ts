/**
 * pi's context estimate, ported from earendil-works/pi#12614
 * (`packages/ai/src/utils/estimate.ts`), used only to cap `max_output_tokens`
 * the way pi does: the caller's cap, else the model's, fitted into the context
 * window with pi's margins.
 */
import type { Message } from "@oh-my-pi/pi-ai";

const CHARS_PER_TOKEN = 3.5;
const ESTIMATED_IMAGE_CHARS = 4800;
const CONTEXT_SAFETY_TOKENS = 4096;
const CONTEXT_SAFETY_RATIO = 0.15;
const MIN_OUTPUT_WITH_RATIO_MARGIN = 32768;
const MIN_MAX_TOKENS = 1;

function safeJsonStringify(value: unknown): string {
  try {
    return JSON.stringify(value) ?? "undefined";
  } catch {
    return "[unserializable]";
  }
}

function estimateTextAndImageChars(content: string | readonly { type: string; text?: string }[]): number {
  if (typeof content === "string") return content.length;
  let chars = 0;
  for (const block of content) chars += block.type === "text" ? (block.text ?? "").length : ESTIMATED_IMAGE_CHARS;
  return chars;
}

export function estimateTextTokens(text: string): number {
  return Math.ceil(text.length / CHARS_PER_TOKEN);
}

function estimateMessageTokens(message: Message): number {
  if (message.role === "user" || message.role === "developer" || message.role === "toolResult") {
    return Math.ceil(estimateTextAndImageChars(message.content) / CHARS_PER_TOKEN);
  }
  let chars = 0;
  for (const block of message.content) {
    if (block.type === "text") chars += block.text.length;
    else if (block.type === "thinking") chars += block.thinking.length;
    else if (block.type === "toolCall") chars += block.name.length + safeJsonStringify(block.arguments).length;
  }
  return Math.ceil(chars / CHARS_PER_TOKEN);
}

/**
 * pi's `estimateContextTokens`.
 *
 * With a usable usage anchor, pi counts that usage plus only the messages after
 * it: the anchor already covers the prompt and tools. Without one, it counts
 * each message, and the prompt and tool declarations are counted as the
 * transcript holds them.
 */
export function estimateContextTokens(
  messages: readonly Message[],
  systemInstruction: string,
  declaredTools: readonly unknown[] | undefined,
): number {
  const systemTokens =
    estimateTextTokens(systemInstruction) +
    (declaredTools && declaredTools.length > 0 ? estimateTextTokens(safeJsonStringify(declaredTools)) : 0);

  let latestPrefixTimestamp = Number.NEGATIVE_INFINITY;
  let usageInfo: { tokens: number; index: number } | undefined;
  for (let index = 0; index < messages.length; index++) {
    const message = messages[index];
    if (message?.role === "assistant") {
      const usage = message.usage;
      const total = usage.totalTokens || usage.input + usage.output + usage.cacheRead + usage.cacheWrite;
      if (
        message.timestamp >= latestPrefixTimestamp &&
        message.stopReason !== "aborted" &&
        message.stopReason !== "error" &&
        total > 0
      ) {
        usageInfo = { tokens: total, index };
      }
    }
    latestPrefixTimestamp = Math.max(latestPrefixTimestamp, message?.timestamp ?? 0);
  }

  if (!usageInfo) {
    let tokens = systemTokens;
    for (const message of messages) tokens += estimateMessageTokens(message);
    return tokens;
  }
  let tokens = usageInfo.tokens;
  for (let index = usageInfo.index + 1; index < messages.length; index++) {
    const message = messages[index];
    if (message) tokens += estimateMessageTokens(message);
  }
  return tokens;
}

/** pi's `clampMaxTokensToContext`: keep room for a higher-than-estimated input count. */
export function clampMaxTokensToContext(contextWindow: number, estimatedInputTokens: number, maxTokens: number): number {
  if (contextWindow <= 0) return Math.max(MIN_MAX_TOKENS, maxTokens);
  const margin = Math.max(CONTEXT_SAFETY_TOKENS, Math.ceil(estimatedInputTokens * CONTEXT_SAFETY_RATIO));
  let room = contextWindow - estimatedInputTokens - margin;
  if (room < MIN_OUTPUT_WITH_RATIO_MARGIN) {
    room = Math.min(MIN_OUTPUT_WITH_RATIO_MARGIN, contextWindow - estimatedInputTokens - CONTEXT_SAFETY_TOKENS);
  }
  return Math.min(maxTokens, Math.max(MIN_MAX_TOKENS, room));
}
