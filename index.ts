/**
 * OMP model prompts maintained in this extension. Installed in the global extensions directory;
 * new omp sessions discover index.ts automatically. Restart omp to load it.
 * Changelog: initial faithful core/shared-builder/tuning port, with omp tool
 * transport adaptation and request-model refresh for supported provider hooks.
 * Changelog: child sessions receive their own model profile while preserving
 * host-owned specialist roles, assignments, tools and completion protocols.
 * Changelog: retain SUPER activation, specialised workflow state and continuation;
 * model profiles own working methods; native tools, permissions and modes remain authoritative.
 * Changelog: active profiles own duplicated todo-turn and eval sh completion rules;
 * pinned native tool mechanics and unsupported-model guidance remain intact.
 * Invoke /super <task> or the specialised /super-* commands.
 * Additional commands: /web-browser, /debugging, /review-work, /eval-integrity,
 * /visual-qa, /visualize, /frontend, /data-scientist, /unslop,
 * /reflection and /refactor. These do not implicitly arm SUPER.
 * All models share one compact SUPER policy; provider hooks refresh stale
 * policy blocks without changing model-specific working profiles.
 * The prompts/super*.md templates support native discovery.
 * SUPER invocations arm the session; existing flags can disable arming/pointers/continuation.
 * Native OMP transports and approval rules replace legacy transport APIs.
 * User/custom prompts, project rules, skills and worker assignments are preserved.
 * Unrecognized templates are left unchanged with a warning. Unsupported models
 * retain omp behavior; runtime requires neither upstream packages nor network access.
 * Cursor blob prompts and providers bypassing onPayload (including command-code-go
 * and GitLab workflow) receive turn-start profiles but cannot refresh them mid-turn.
 * Regression checks: bun test in this directory. Model templates live in
 * prompts/models/; src/request/presets.ts assembles them for the active OMP capabilities.
 */
import { codeModeGuidance, type ToolInfo } from "./src/request/code-mode";
import { PRESET_REGION, nativeFallbackBehavior, replaceHostBehavior, taskWorkerSelection } from "./src/request/host";
import { adaptOrchestrateNotice, projectHostGuidance } from "./src/request/host-guidance";
import { createCodexCodeModeChain, requestToolView, rewritePresetPayload, rewriteToolGuidancePayload, syncCodeModeBlock } from "./src/request/payload";
import type { CodexCompletion } from "./src/request/payload";
import { renderPreset } from "./src/request/presets";
import { GEMINI_ARGON_PRESET, resolvePresetName } from "./prompts/models/catalog.js";
import { resolveSWEPreset } from "./prompts/models/model-matchers.js";
import { requestModelId } from "./src/request/request-tools";
import type { PresetModel, PresetOptions } from "./src/request/presets";
import { adaptPrewalkNotice, registerPrewalk } from "./src/workflows/prewalk";
import type { PrewalkApi } from "./src/workflows/prewalk";
import { admittedShippedSkill, registerSuper, superDirective } from "./src/workflows/super";
import type { SuperApi, SuperContext } from "./src/workflows/super";
import { registerSuperstackKeyword } from "./src/workflows/superstack-keyword";
import { registerUpdateCheck, type UpdateCheckApi } from "./src/update-check";
import type registerGoogleAiUltra from "./google-ai-ultra/index";

interface PromptContext extends SuperContext {
  model?: PresetModel & { api: string; baseUrl?: string };
  mode: "tui" | "rpc" | "json" | "print";
  ui: { notify(message: string, level: "warning"): void };
}
interface ModelPromptApi {
  setLabel(label: string): void;
  getAllTools(): ToolInfo[];
  on(event: "before_agent_start", handler: (event: { systemPrompt: string[] }, ctx: PromptContext) => { systemPrompt: string[] } | undefined): void;
  on(event: "context", handler: (event: { messages: Record<string, unknown>[] }, ctx: PromptContext) => { messages: Record<string, unknown>[] } | undefined): void;
  on(event: "before_provider_request", handler: (event: { payload: unknown }, ctx: PromptContext) => unknown): void;
  on(event: "assistant_message", handler: (event: { message: CodexCompletion }, ctx: PromptContext) => void): void;
}

type ExtensionApi = ModelPromptApi & SuperApi & PrewalkApi & UpdateCheckApi &
  Parameters<typeof registerGoogleAiUltra>[0];

function markPreset(prompt: string, subagent: boolean, guidance: string): string {
  const opening = subagent ? "You are a subagent, not the main agent.\n\n" : "";
  const scope = subagent
    ? "\n\n## Delegated execution\n\nApply this model's working methods within the host-provided specialist role and assigned task. The host's child role, tool restrictions, shared context, assignment, cooperation rules and completion/output protocol take precedence over generic directions in this preset. Preserve read-only and no-edit limits; do not acquire tools or permissions from this text. Do not take over the parent's orchestration, user-facing routing lines, progress reports or todo tracking. Follow the child's verification limits and return required evidence and unrun checks to the parent; do not run builds, tests or formatters when the host forbids them. Finish through the host's actual child completion protocol, including yield only when provided."
    : "";
  return `<omp-model-preset>\n${opening}${prompt}${guidance ? `\n\n${guidance}` : ""}${scope}\n</omp-model-preset>`;
}

export default async function ompSuper(pi: ExtensionApi): Promise<void> {
  pi.setLabel("gjc-superkit");
  if (pi.registerProvider) {
    // OMP supplies host-only pi-ai modules; offline package imports do not.
    const { default: registerGoogleAiUltra } = await import("./google-ai-ultra/index");
    registerGoogleAiUltra(pi);
  }
  registerSuper(pi, registerSuperstackKeyword(pi));
  registerUpdateCheck(pi);
  let originalBehavior: string | undefined;
  let originalHost: string | undefined;
  let options: PresetOptions = { surface: "terminal", toolNames: [] };
  const profiles = new Map<string, { prompt: string; modelGuidance: boolean }>();
  const codexChain = createCodexCodeModeChain();
  let warned = false;
  function enabledTools(): ToolInfo[] {
    const active = new Set(pi.getActiveTools());
    return pi.getAllTools().filter(tool => active.has(tool.name));
  }
  function profileKey(model: PresetModel, toolNames: string[], guidance: string): string {
    return JSON.stringify([model.provider, model.id, model.name, model.identity, toolNames, guidance]);
  }

  pi.on("before_agent_start", (event, ctx) => {
    originalBehavior = undefined;
    originalHost = undefined;
    profiles.clear();
    options = {
      // print/json are non-interactive machine/app surfaces: terminal routing
      // lines would become user-visible output. Only the TUI gets terminal
      // routing instructions.
      surface: ctx.agent.kind === "main" && ctx.mode === "tui" ? "terminal" : "app",
      subagent: ctx.agent.kind === "sub",
      // OMP also reuses this base for tool-free side turns that bypass the
      // provider hook and to replay a severed Codex chain. Prefer capability-
      // dependent instructions on the wire when the transport exposes it.
      toolNames: [],
    };
    const preset = ctx.model ? renderPreset(ctx.model, options) : undefined;
    // Only the base role is replaced. OMP appends the child's specialist role,
    // assignment and completion contract in later blocks, which remain intact.
    // The ACP-based Antigravity CLI passes the session prompt and live tool
    // roster to its own bridge; it does not invoke the provider-payload hook.
    const acpGuidance = ctx.model?.api === "antigravity-acp" && preset?.name === GEMINI_ARGON_PRESET
      ? codeModeGuidance(enabledTools()) : "";
    const prompt = preset && acpGuidance
      ? `${preset.prompt}\n\nUse the following guidance only when the current request exposes a callable Eval tool. Without Eval, use the advertised native routes.`
      : preset?.prompt ?? "";
    const marked = markPreset(prompt, ctx.agent.kind === "sub", acpGuidance);
    const result = replaceHostBehavior(event.systemPrompt, marked);
    if (!result) {
      if (!warned) {
        ctx.ui.notify("OMP prompts: custom or unfamiliar system template preserved; model preset replacement not applied.", "warning");
        warned = true;
      }
      return;
    }
    originalBehavior = result.originalBehavior;
    if (preset && ctx.model && !acpGuidance) profiles.set(profileKey(ctx.model, options.toolNames, ""), { prompt: marked, modelGuidance: true });
    if (!preset) result.blocks[0] = result.blocks[0].replace(marked, () => markPreset(nativeFallbackBehavior(result.originalBehavior), ctx.agent.kind === "sub", ""));
    originalHost = result.blocks[0];
    result.blocks[0] = projectHostGuidance(result.blocks[0], originalHost, preset !== undefined, originalBehavior);
    result.blocks.splice(1, 0, `# User-ordered TODOs
When the user specifies a TODO order, including expressly requiring a document's order, treat it as a scope limit until the user changes it, even in goal or orchestration mode. Work on the first unfinished TODO only; parallelize within it, and do not start, delegate, or verify later items before it is complete. If that item is blocked, report what would unblock it without advancing.

Reading a numbered handoff or creating your own TODO order does not by itself fix the execution order. Preserve real dependencies and scope restrictions. If the user allows skipping blocked items, or the order was your own, leave the blocked item open and continue the next authorized independent item.`);
    if (ctx.agent.kind === "main" && !pi.getFlag("omo-ulw-workflows-disabled") && admittedShippedSkill(pi, ctx, "moonshot")) {
      result.blocks.splice(2, 0, `# Automatic Moonshot
Even outside Superstack, read \`skill://moonshot\` when the user explicitly requests a Moonshot Engineering mode: an order-of-magnitude performance gain, radical codebase reduction without breaking behavior, turning historical bug fixes into property tests, or proving or falsifying implicit invariants. No keyword is needed. An explicit workflow or opt-out takes precedence. Do not infer this from routine fixes, ordinary refactors or reviews, task size, quoted examples, tool output, or continuation notices. A plan or audit does not authorize implementation.

Selecting this playbook changes only how you do the authorized task. It does not enable Superstack, create a SUPER goal, resume paused work, or authorize background execution.`);
    }
    return { systemPrompt: result.blocks };
  });

  pi.on("context", (event, ctx) => {
    if (originalHost === undefined || !ctx.model || !renderPreset(ctx.model, options)) return;
    let changed = false;
    const messages = event.messages.map(message => {
      if (message.role !== "custom" || typeof message.customType !== "string" || typeof message.content !== "string") return message;
      const content = message.customType === "orchestrate-notice"
        ? adaptOrchestrateNotice(message.content) : adaptPrewalkNotice(message.customType, message.content);
      if (content === message.content) return message;
      changed = true;
      return { ...message, content };
    });
    return changed ? { messages } : undefined;
  });

  // The awaited finalize hook runs before tool dispatch / the next delta;
  // message_end notifications can race the next provider request.
  pi.on("assistant_message", (event, ctx) => codexChain.complete(event.message, ctx.sessionManager));

  pi.on("before_provider_request", (event, ctx) => {
    if (!ctx.model) return;
    const payload = ctx.agent.kind === "main" ? rewritePresetPayload(event.payload, ctx.model.api,
      `<omp-ulw-policy>\n<ultrawork-mode>${superDirective}</ultrawork-mode>\n</omp-ulw-policy>`,
      /<(om[op]-ulw-policy)>[\s\S]*?<\/\1>/g) : event.payload;
    const enabled = enabledTools();
    const api = ctx.model.api;
    const chain = codexChain.request(payload, ctx.model, ctx.sessionManager);
    const available = requestToolView(chain?.toolView ?? payload, api, enabled);
    // A concrete Gemini or Devin SWE backend can differ from its router's
    // display model. Use the wire assignment only to select the prompt.
    const id = requestModelId(payload, ctx.model.api);
    const model = id && id !== ctx.model.id &&
      (resolvePresetName({ id }) === GEMINI_ARGON_PRESET || (api === "devin-agent" && resolveSWEPreset(id) !== undefined))
      ? { provider: ctx.model.provider, id } : ctx.model;
    const guidance = codeModeGuidance(available);
    chain?.observe(guidance);
    const syncGuidance = () => syncCodeModeBlock(payload, api, guidance, chain?.previousGuidance);
    if (originalBehavior === undefined || originalHost === undefined) return syncGuidance();
    const requestOptions = { ...options, toolNames: available.map(tool => tool.name) };
    const key = profileKey(model, requestOptions.toolNames, guidance);
    let replacement = profiles.get(key);
    if (replacement === undefined) {
      const preset = renderPreset(model, requestOptions);
      replacement = { prompt: markPreset(preset?.prompt ?? nativeFallbackBehavior(originalBehavior), ctx.agent.kind === "sub", guidance), modelGuidance: preset !== undefined };
      profiles.set(key, replacement);
    }
    const host = originalHost;
    const opening = host.slice(0, host.indexOf("<omp-model-preset>"));
    const { prompt, modelGuidance } = replacement;
    let ownedHost: string | undefined;
    const projected = rewritePresetPayload(payload, ctx.model.api, text => {
      if (ownedHost !== undefined) return text;
      for (const role of text.matchAll(PRESET_REGION)) {
        const start = role.index - opening.length;
        if (start < 0 || !text.startsWith(opening, start)) continue;
        // A provider may join its own system block before the native host
        // block. A quoted marker in the middle of an instruction is not ours.
        const prefix = text.slice(0, start);
        if (prefix && !/\r?\n\r?\n$/.test(prefix)) continue;
        const after = text.slice(role.index + role[0].length);
        if (!/^\s*[§⁂] Runtime\n/.test(after)) continue;
        ownedHost = projectHostGuidance(opening + prompt + after, host, modelGuidance, originalBehavior);
        return prefix + ownedHost;
      }
      return text;
    }, /^[\s\S]+$/);
    // A revived worker can send its unmarked base even after replaying the start
    // hook. Add usage guidance without taking ownership of that role or assignment.
    if (ownedHost === undefined) return syncGuidance();
    if (!modelGuidance) return projected;
    const toolPolicy = /\n[§⁂] Tool Policy\n([\s\S]*?)\n[§⁂] Workflow\n/.exec(ownedHost)?.[1];
    const workerSelectionInSystem = toolPolicy?.includes(`\n\n${taskWorkerSelection}\n`) ?? false;
    return rewriteToolGuidancePayload(projected, ctx.model.api, prompt, { enabled, workerSelectionInSystem });
  });
  registerPrewalk(pi);
}
