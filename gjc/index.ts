// SPDX-License-Identifier: MIT
// Copyright (c) 2025 Mario Zechner (upstream pi-mono)
// Copyright (c) 2026 Yeongyu Kim and senpi contributors
// Full permission and warranty notice: ./LICENSE.
import { isGpt62Model } from "../prompts/models/model-matchers.js";
import { ADDITION_MARKER, buildBehavior } from "./behavior.ts";

/** Exact GJC release whose public extension contract this extension targets. */
export const SUPPORTED_GJC_VERSION = "0.22.3";

// Structural subset of the public GJC v0.22.3 extension API. No runtime SDK import:
// filesystem extensions must also load in the compiled CLI without node_modules.
export interface BeforeAgentStartEvent {
  systemPrompt: string[];
}
export interface ExtensionUiContext {
  notify(message: string, type?: "info" | "warning" | "error"): void;
}
export interface ExtensionContext {
  ui?: ExtensionUiContext;
  model?: { id: string; name?: string };
  sessionMetadata?: {
    kind: "main" | "sub";
    taskDepth: number;
    parentTaskPrefix?: string;
    currentAgentType?: string;
  };
  getActiveTools(): string[];
}
export interface ExtensionAPI {
  pi: { VERSION: string };
  on(
    event: "before_agent_start",
    handler: (event: BeforeAgentStartEvent, context: ExtensionContext) => { systemPrompt: string[] } | undefined,
  ): void;
}

export type Selection = {
  status: "applied" | "skipped" | "refused";
  reason: string;
  systemPrompt: string[];
};

/** No template matching or substitution: every incoming block remains byte-identical. */
export function selectBehavior(event: BeforeAgentStartEvent, ctx: ExtensionContext): Selection {
  const unchanged = (status: "skipped" | "refused", reason: string): Selection => ({
    status,
    reason,
    systemPrompt: event.systemPrompt,
  });
  // Snapshot this invocation's live getter, not the factory's initial model.
  const model = ctx.model;
  if (
    !model ||
    typeof model.id !== "string" ||
    !model.id.trim() ||
    (model.name !== undefined && typeof model.name !== "string")
  ) {
    return unchanged("skipped", "unknown-model");
  }
  if (!isGpt62Model(model)) return unchanged("skipped", "non-target-model");

  // Read the live session classification for this invocation.
  const metadata = ctx.sessionMetadata;
  if (
    !metadata ||
    !["main", "sub"].includes(metadata.kind) ||
    !Number.isInteger(metadata.taskDepth) ||
    metadata.taskDepth < 0
  ) {
    return unchanged("refused", "unknown-session-role");
  }
  if (
    metadata.kind === "main" &&
    (metadata.taskDepth !== 0 || metadata.currentAgentType !== undefined || metadata.parentTaskPrefix !== undefined)
  ) {
    return unchanged("refused", "contradictory-main-role");
  }
  if (
    !Array.isArray(event.systemPrompt) ||
    event.systemPrompt.length === 0 ||
    !event.systemPrompt.every(block => typeof block === "string")
  ) {
    return unchanged("refused", "invalid-prompt-blocks");
  }
  // Never remove marker-shaped user content or guess ownership of an old appendix.
  // The released host supplies a rebuilt baseline each turn. Refuse unexpected
  // preexisting additions instead of accumulating or rewriting foreign content.
  if (event.systemPrompt.some(block => block.includes(ADDITION_MARKER))) {
    return unchanged("refused", "preexisting-addition-marker");
  }

  // A missing, throwing or malformed live tool view cannot silently become an
  // empty tool list: that would misdescribe the host contract to the model.
  let tools: unknown;
  try {
    tools = ctx.getActiveTools();
  } catch {
    return unchanged("refused", "unknown-tool-contract");
  }
  if (!Array.isArray(tools) || !tools.every(tool => typeof tool === "string")) {
    return unchanged("refused", "unknown-tool-contract");
  }
  return {
    status: "applied",
    reason: "additive-only",
    systemPrompt: [...event.systemPrompt, buildBehavior(metadata.kind === "sub", tools)],
  };
}

function refusalWarning(reason: string): string {
  return `GJC Astra/Sol extension left this turn unchanged (${reason}).`;
}

export default function activate(gjc: ExtensionAPI): void {
  // Admission happens before any handler registration so an incompatible host
  // records a static load failure instead of running a partially bound extension.
  const version = gjc.pi?.VERSION;
  if (version !== SUPPORTED_GJC_VERSION) {
    const found = typeof version === "string" ? version : "none";
    throw new Error(`GJC Astra/Sol extension requires GJC ${SUPPORTED_GJC_VERSION}; found ${found}.`);
  }

  const warnedReasons = new Set<string>();
  gjc.on("before_agent_start", (event, ctx) => {
    const selection = selectBehavior(event, ctx);
    if (selection.status === "applied") return { systemPrompt: selection.systemPrompt };
    if (selection.status === "refused" && !warnedReasons.has(selection.reason)) {
      warnedReasons.add(selection.reason);
      try {
        ctx.ui?.notify(refusalWarning(selection.reason), "warning");
      } catch {
        // A failing notification surface must not corrupt the host workflow.
      }
    }
    return undefined;
  });
}
