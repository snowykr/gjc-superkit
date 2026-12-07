/**
 * pi's message transform, ported from earendil-works/pi#12614
 * (`packages/ai/src/api/transform-messages.ts`).
 *
 * pi's version also replays `system` messages; OMP carries the prompt in
 * `Context.systemPrompt` instead, so those branches are dropped. OMP developer
 * messages (including synthetic continuations) form input boundaries like user
 * messages. Everything else is pi's behavior, which differs from
 * OMP's general-purpose replay repairer in ways that change the bytes:
 *
 * - Thinking from another model is dropped, never demoted to visible text.
 * - Tool call ids are never rewritten; pi passes no id normalizer.
 * - A still-unanswered call gets an error result `"No result provided"` at the
 *   next assistant/user/developer boundary or at the end, never by looking
 *   ahead.
 * - Incomplete (`error`/`aborted`) turns are skipped whole.
 */
import type { AssistantMessage, ImageContent, Message, Model, TextContent, ToolCall, ToolResultMessage } from "@oh-my-pi/pi-ai";

const NON_VISION_USER_IMAGE_PLACEHOLDER = "(image omitted: model does not support images)";
const NON_VISION_TOOL_IMAGE_PLACEHOLDER = "(tool image omitted: model does not support images)";

function replaceImagesWithPlaceholder(content: (TextContent | ImageContent)[], placeholder: string): TextContent[] {
  const result: TextContent[] = [];
  let previousWasPlaceholder = false;
  for (const block of content) {
    if (block.type === "image") {
      if (!previousWasPlaceholder) result.push({ type: "text", text: placeholder });
      previousWasPlaceholder = true;
      continue;
    }
    result.push(block);
    previousWasPlaceholder = block.text === placeholder;
  }
  return result;
}

function downgradeUnsupportedImages(messages: Message[], model: Model): Message[] {
  if (model.input.includes("image")) return messages;
  return messages.map(message => {
    if (message.role === "user" || message.role === "developer") {
      // A string prompt carries no image to replace.
      if (typeof message.content === "string") return message;
      return { ...message, content: replaceImagesWithPlaceholder(message.content, NON_VISION_USER_IMAGE_PLACEHOLDER) };
    }
    if (message.role === "toolResult") {
      return { ...message, content: replaceImagesWithPlaceholder(message.content, NON_VISION_TOOL_IMAGE_PLACEHOLDER) };
    }
    return message;
  });
}

/** pi's `transformMessages(messages, model)` with no id normalizer. */
export function transformPiMessages(messages: Message[], model: Model): Message[] {
  const normalizedMessages = messages.map(message =>
    message.content == null ? ({ ...message, content: [] } as Message) : message,
  );
  const imageAwareMessages = downgradeUnsupportedImages(normalizedMessages, model);

  const transformed = imageAwareMessages.map(message => {
    if (message.role !== "assistant") return message;
    const isSameModel =
      message.provider === model.provider && message.api === model.api && message.model === model.id;
    const content = message.content.flatMap(block => {
      if (block.type === "thinking") {
        // Foreign thinking is dropped: its signature only validates on the model
        // that produced it, and replaying the readable text makes the new model
        // treat it as part of the visible reply.
        if (!isSameModel) return [];
        // Signed thinking replays even when its text is empty; OMP keeps redacted
        // Anthropic reasoning in a separate block type that never reaches Google.
        if (block.thinkingSignature) return block;
        if (!block.thinking || block.thinking.trim() === "") return [];
        return block;
      }
      if (block.type === "text") return isSameModel ? block : { type: "text" as const, text: block.text };
      if (block.type === "toolCall") {
        if (!isSameModel && block.thoughtSignature) {
          const { thoughtSignature: _dropped, ...rest } = block;
          return rest;
        }
        return block;
      }
      return block;
    });
    return { ...message, content };
  });

  // Second pass: synthetic results for orphaned tool calls, in pi's order.
  const result: Message[] = [];
  let pendingToolCalls: ToolCall[] = [];
  let existingToolResultIds = new Set<string>();
  const closePendingToolCalls = () => {
    for (const call of pendingToolCalls) {
      if (existingToolResultIds.has(call.id)) continue;
      result.push({
        role: "toolResult",
        toolCallId: call.id,
        toolName: call.name,
        content: [{ type: "text", text: "No result provided" }],
        isError: true,
        timestamp: Date.now(),
      } as ToolResultMessage);
    }
    pendingToolCalls = [];
    existingToolResultIds = new Set();
  };

  for (const message of transformed) {
    if (message.role === "assistant") {
      closePendingToolCalls();
      // An errored or aborted turn is not replayed: it may hold partial content.
      if (message.stopReason === "error" || message.stopReason === "aborted") continue;
      const calls = message.content.filter((block): block is ToolCall => block.type === "toolCall");
      if (calls.length > 0) {
        pendingToolCalls = calls;
        existingToolResultIds = new Set();
      }
      result.push(message);
    } else if (message.role === "toolResult") {
      existingToolResultIds.add(message.toolCallId);
      result.push(message);
    } else if (message.role === "user" || message.role === "developer") {
      // A new user or developer turn interrupts tool flow.
      closePendingToolCalls();
      result.push(message);
    } else {
      result.push(message);
    }
  }

  closePendingToolCalls();
  return result;
}

export type { AssistantMessage };
