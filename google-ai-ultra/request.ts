/**
 * The Interactions request body exactly as earendil-works/pi#12614 builds it.
 *
 * pi's `buildRequest`/`convertMessages` (packages/ai/src/api/google-interactions.ts)
 * are reproduced field for field so the endpoint receives the same bytes from
 * the same transcript:
 *
 * - `model`, `store: false`, `stream: true`.
 * - `system_instruction`: the prompt text, text blocks joined with "\n".
 * - `tools`: `{ type: "function", name, description, parameters }`, the declared
 *   JSON schema unmodified (pi passes `tool.parameters` through; only strict
 *   mode rewrites it, and the interactions API does not use strict).
 * - `generation_config` omitted entirely when empty, else `thinking_level`,
 *   `thinking_summaries: "auto"`, `max_output_tokens`, `tool_choice`.
 * - `input`: user_input / thought / model_output / function_call /
 *   function_result steps with pi's exact merge and sentinel rules. OMP
 *   developer messages (including synthetic continuations) map to
 *   `user_input`, matching the pinned OMP Google Interactions converter.
 *
 * Unpaired surrogates are removed (pi's `sanitizeSurrogates`), not replaced.
 */
import type { Context, ImageContent, Model, TextContent, Tool } from "@oh-my-pi/pi-ai";
import type { GoogleInteractionsOptions } from "@oh-my-pi/pi-ai/providers/google-interactions";
import { arkToWireSchema, isArkSchema } from "@oh-my-pi/pi-ai/utils/schema";
import { clampMaxTokensToContext, estimateContextTokens } from "./estimate";
import { transformPiMessages } from "./transform";

/** Signature Google documents for replaying function calls the model did not sign. */
export const SKIP_THOUGHT_SIGNATURE = "skip_thought_signature_validator";

type WireText = { type: "text"; text: string };
type WireImage = { type: "image"; mime_type: string; data: string };
type WireContent = WireText | WireImage;

export type PiInteractionStep =
  | { type: "user_input"; content: WireContent[] }
  | { type: "thought"; signature?: string; summary?: WireText[] }
  | { type: "function_call"; id: string; name: string; arguments: Record<string, unknown> }
  | { type: "function_result"; call_id: string; name: string; result: string | WireContent[]; is_error?: true }
  | { type: "model_output"; content: WireText[] };

export interface PiInteractionsRequest {
  model: string;
  store: false;
  stream: true;
  system_instruction?: string;
  tools?: { type: "function"; name: string; description: string; parameters: unknown }[];
  generation_config?: {
    thinking_level?: string;
    thinking_summaries?: "auto";
    max_output_tokens?: number;
    tool_choice?: unknown;
  };
  input: PiInteractionStep[];
}

/**
 * pi sends a tool's declared JSON Schema untouched (`getJsonSchemaToolParameters(tool, false)`).
 * OMP tool declarations may carry an ArkType schema, which has no JSON form
 * until converted; those are converted once, then sent as declared.
 */
function piToolDeclaration(tool: Tool) {
  return {
    type: "function" as const,
    name: tool.name,
    description: tool.description,
    parameters: isArkSchema(tool.parameters) ? arkToWireSchema(tool.parameters) : tool.parameters,
  };
}

/**
 * pi sends `toolChoice` verbatim; its vocabulary is the string forms only. The
 * host's named-tool form (`{ mode: "ANY", allowedFunctionNames }`) has no pi
 * counterpart, so it keeps this API's documented allow-list shape.
 */
function piToolChoice(choice: NonNullable<GoogleInteractionsOptions["toolChoice"]>): unknown {
  if (typeof choice === "string") return choice;
  return { allowed_tools: { mode: "any", tools: [...choice.allowedFunctionNames] } };
}

/** pi's `sanitizeSurrogates`: drop unpaired surrogates instead of replacing them. */
export function sanitizeSurrogates(text: string): string {
  return text.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "");
}

function convertContent(content: TextContent | ImageContent): WireContent {
  return content.type === "text"
    ? { type: "text", text: sanitizeSurrogates(content.text) }
    : { type: "image", mime_type: content.mimeType, data: content.data };
}

function convertMessages(model: Model<"google-interactions">, context: Context): PiInteractionStep[] {
  const steps: PiInteractionStep[] = [];
  // pi passes no id normalizer here, so tool call ids replay verbatim.
  for (const message of transformPiMessages(context.messages, model)) {
    // Preserve OMP developer guidance as user_input, like its native
    // Google Interactions converter; pi's remaining step rules stay intact.
    if (message.role === "user" || message.role === "developer") {
      const content =
        typeof message.content === "string"
          ? [{ type: "text" as const, text: sanitizeSurrogates(message.content) }]
          : message.content.map(convertContent);
      if (content.length > 0) steps.push({ type: "user_input", content });
    } else if (message.role === "assistant") {
      let signed = false;
      for (const block of message.content) {
        if (block.type === "thinking") {
          signed ||= Boolean(block.thinkingSignature);
          steps.push({
            type: "thought",
            ...(block.thinkingSignature && { signature: block.thinkingSignature }),
            ...(block.thinking.trim() && {
              summary: [{ type: "text", text: sanitizeSurrogates(block.thinking) }],
            }),
          });
        } else if (block.type === "text") {
          if (!block.text) continue;
          const previous = steps.at(-1);
          const text = { type: "text" as const, text: sanitizeSurrogates(block.text) };
          if (previous?.type === "model_output") previous.content = [...(previous.content ?? []), text];
          else steps.push({ type: "model_output", content: [text] });
        } else if (block.type === "toolCall") {
          // Gemini rejects a current-turn call without a signed thought before it.
          if (!signed) {
            steps.push({ type: "thought", signature: SKIP_THOUGHT_SIGNATURE });
            signed = true;
          }
          steps.push({ type: "function_call", id: block.id, name: block.name, arguments: block.arguments });
        }
      }
    } else if (message.role === "toolResult") {
      const images = message.content.filter((item): item is ImageContent => item.type === "image");
      const text = message.content
        .filter((item): item is TextContent => item.type === "text")
        .map(item => item.text)
        .join("\n");
      steps.push({
        type: "function_result",
        call_id: message.toolCallId,
        name: message.toolName,
        result:
          images.length > 0
            ? [
                ...(text ? [{ type: "text" as const, text: sanitizeSurrogates(text) }] : []),
                ...images.map(convertContent),
              ]
            : sanitizeSurrogates(text),
        ...(message.isError && { is_error: true as const }),
      });
    }
  }
  return steps;
}

/**
 * pi's `buildRequest`. OMP carries the prompt as `Context.systemPrompt`
 * blocks, which pi's `getSystemMessageText` would render as the message
 * content plus its sections, non-empty parts joined with a blank line.
 */
export function buildPiInteractionsRequest(
  model: Model<"google-interactions">,
  context: Context,
  options: GoogleInteractionsOptions = {},
): PiInteractionsRequest {
  // pi renders a system message as its content plus each section, joining the
  // non-empty parts with a blank line (`getSystemMessageText`).
  const systemInstruction = (context.systemPrompt ?? []).filter(part => part.length > 0).join("\n\n");
  // pi resolves tools through an ordered name-keyed map: a later declaration
  // replaces the earlier one but keeps its position.
  const roster = new Map<string, Tool>();
  for (const tool of context.tools ?? []) roster.set(tool.name, tool);
  const tools = [...roster.values()].map(piToolDeclaration);

  const generationConfig: NonNullable<PiInteractionsRequest["generation_config"]> = {};
  if (options.thinkingLevel) {
    // pi's `thinking_level` is its lowercase level name (`low`, `xhigh`); the
    // host maps efforts to Google's enum casing, so lower it back.
    generationConfig.thinking_level = options.thinkingLevel.toLowerCase();
    generationConfig.thinking_summaries = "auto";
  }
  // pi's `buildRequest` sends a cap only when the caller supplied one: its
  // simple path fills the model default first, while a direct stream call with
  // no cap omits `max_output_tokens` entirely.
  if (options.maxTokens !== undefined) {
    generationConfig.max_output_tokens = clampMaxTokensToContext(
      // A row without a window has no room to fit; pi's rows always carry one.
      model.contextWindow ?? 0,
      // pi estimates the transcript's own tool declarations, not the wire objects.
      estimateContextTokens(context.messages, systemInstruction, context.tools),
      options.maxTokens,
    );
  }
  if (tools.length > 0 && options.toolChoice) generationConfig.tool_choice = piToolChoice(options.toolChoice);

  return {
    model: model.id,
    store: false,
    stream: true,
    ...(systemInstruction && { system_instruction: sanitizeSurrogates(systemInstruction) }),
    ...(tools.length > 0 && { tools }),
    ...(Object.keys(generationConfig).length > 0 && { generation_config: generationConfig }),
    input: convertMessages(model, context),
  };
}
