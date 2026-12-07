// Run with: bun tests/super-host-check.ts [--superstack-only | --goal-only] (requires installed omp).
import { strict as assert } from "node:assert";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { renderPreset } from "../src/request/presets";
import { loopbackModelCatalog } from "./fixtures/loopback-model-catalog";

const requests: unknown[] = [];
const messageTypes: string[] = [];
let continuationState: { kind: string; path: string } | undefined;
let scenarioRequests = 0;
let abortProbe: (() => void) | undefined;
const stackAbortProbe = "STACK-ABORT-ACTIVE-GRANT";
const defaultProbeModel = "gpt-6.1-sol";
const nativeNotices: readonly string[] = ["ultrathink-notice", "orchestrate-notice", "workflow-notice", "jevify-notice"];
const compactFocus = "SUPERSTACK-COMPACTION-FOCUS";
const compactHistory = "SUPERSTACK-COMPACTED-HISTORY";
const childTrigger = "SUPERSTACK-NATIVE-CHILD-PROBE";
const childAssignment = "SUPERSTACK-CHILD-ASSIGNMENT";
const childDone = "SUPERSTACK-CHILD-COMPLETE";
const moonshotWorkerTrigger = "MOONSHOT-NATIVE-WORKER-PROBE";
const moonshotAssignment = `Audit one implicit invariant without edits. Read the Moonshot procedure, then reply. ${childAssignment}`;
const goalBlockerQuote = "Only the owner has the decryption key. It cannot be obtained this session, and no independent work remains.";
const goalStopQuote = "Pause this entire goal now. Leave the remaining decryption work paused until I resume it.";
const goalScenarios = {
  sameEvidence: {
    userText: "Use SHA-256, not MD5.\nSUPER-GOAL-SAME-EVIDENCE",
    verdict: { decision: "continue" },
    calls: [
      { id: "super_goal_model_pause", name: "goal", args: { op: "pause" }, refused: true },
      {
        id: "super_goal_rephrased_ask", name: "ask",
        args: { html: '<form><label>What hash function should I use to verify the fixture? <input name="algorithm" required></label></form>' },
        refused: true,
      },
      { id: "super_goal_retry_pause", name: "goal", args: { op: "pause" }, refused: true },
    ],
  },
  branchAsk: {
    userText: "The fixture manifest confirms SHA-256 and supplies the expected digest.\nSUPER-GOAL-BRANCH-ASK",
    verdict: { decision: "continue" },
    calls: [{
      id: "super_goal_branch_ask", name: "ask",
      args: { html: '<form><label>What color should the other project use for its logo? <input name="color" required></label></form>' },
      refused: true,
    }],
  },
  nativeStop: {
    userText: goalStopQuote,
    command: "/skill:superstack",
    // This answers what the operator requested, even when the proposed action is ask.
    verdict: { decision: "user_requested", action: "pause", quote: goalStopQuote },
    calls: [
      {
        id: "super_goal_stop_ask", name: "ask",
        args: { html: '<form><label>When should the other project schedule its demo? <input name="time" required></label></form>' },
        refused: true,
      },
      { id: "super_goal_stop_pause", name: "goal", args: { op: "pause" }, refused: false },
    ],
  },
  blocker: {
    userText: goalBlockerQuote,
    verdict: {
      decision: "blocked", quote: goalBlockerQuote,
      unblock: "The owner supplies the decryption key.", answersBlocker: false,
    },
    calls: [{ id: "super_goal_whole_blocker", name: "goal", args: { op: "pause" }, refused: false }],
  },
} as const;
type GoalScenario = typeof goalScenarios[keyof typeof goalScenarios];
const dialogMethods = new Set(["ask", "confirm", "editor", "form", "input", "select"]);
const decisionReadProbe = "SUPERKIT-DECISION-READ";
const blastRadiusReadProbe = "SUPERKIT-BLAST-RADIUS-READ";
const preEditReadProbe = "SUPERKIT-PRE-EDIT-READ";
const preEditWriteProbe = "SUPERKIT-PRE-EDIT-WRITE";
const preEditNativeWriteProbe = "SUPERKIT-PRE-EDIT-NATIVE-WRITE";
const preEditSkill = "principle-subtract-before-you-add";
const preEditPath = `skill://${preEditSkill}`;
const ordinaryPreEditPath = "skill://programming/references/pre-edit.md";
const preEditMixedProbe = "SUPERKIT-PRE-EDIT-MIXED";
const preEditPreparedProbe = "SUPERKIT-PRE-EDIT-PREPARED";
const attackPremiseSkill = "principle-attack-the-premise";
const decisionPrinciples = [
  attackPremiseSkill,
  "principle-make-operations-idempotent",
  "principle-separate-before-serializing-shared-state",
  preEditSkill,
] as const;
const preEditFile = "pre-edit-fixture.txt";
let preEditWriteTarget: string | undefined;
const decisionReadId = "superkit_decision_skill_read";
const stackSkillNames = Array.from(
  readFileSync(resolve("skills/superstack/references/pstack-catalog.md"), "utf8")
    .matchAll(/^- \[`([\w-]+)`\]\(\.\.\/\.\.\/\1\/SKILL\.md\)/gm),
  match => match[1],
);
const moonshotReadProbe = "MOONSHOT-SKILL-READ";
const moonshotBenchmarkProbe = "MOONSHOT-BENCHMARK-READ";
const fullStackReadProbe = "SUPERSTACK-FULL-READ";
const moonshotPath = "skill://moonshot";
const stackPlaybookReads = [
  { probe: "SUPERSTACK-PERF-ISSUE-READ", file: "references/perf-issue.md", task: "Diagnose this one export slowdown from a trace; do not edit." },
  { probe: "SUPERSTACK-HILLCLIMB-READ", file: "references/hillclimb.md", task: "Iterate on export latency with a fixed target and regression gate." },
] as const;
const todoProbe = "SUPERKIT-NATIVE-TODO";
const todoTarget = "Verify the native checklist by exact task text";
const todoUnrelated = "Verify a different checklist item";
const todoViewId = "superkit_todo_view";
const todoCalls = [
  { id: "superkit_todo_init", name: "todo", args: { op: "init", items: [todoTarget, todoUnrelated] } },
  { id: "superkit_todo_done", name: "todo", args: { op: "done", task: todoTarget } },
  { id: todoViewId, name: "todo", args: { op: "view" } },
  // Finish the probe's own work after the intermediate readback; otherwise OMP resumes it.
  { id: "superkit_todo_finish", name: "todo", args: { op: "done", task: todoUnrelated } },
] as const;
let servingModel = defaultProbeModel;
const server = Bun.serve({
  hostname: "127.0.0.1", port: 0,
  async fetch(request) {
    const path = new URL(request.url).pathname;
    if (request.method === "GET") return loopbackModelCatalog(path, [servingModel]);
    assert.equal(request.method, "POST");
    assert.equal(path, "/v1/chat/completions");
    const body: unknown = await request.json();
    requests.push(body);
    scenarioRequests++;
    if (continuationState?.kind === "run-native" && (scenarioRequests === 2 || scenarioRequests === 3)) {
      const boulder: unknown = JSON.parse(readFileSync(continuationState.path, "utf8"));
      assert(typeof boulder === "object" && boulder !== null && "works" in boulder && typeof boulder.works === "object" && boulder.works !== null && "probe" in boulder.works);
      const work = boulder.works.probe;
      assert(typeof work === "object" && work !== null && "execution_tasks" in work && Array.isArray(work.execution_tasks));
      for (const task of work.execution_tasks) {
        assert(typeof task === "object" && task !== null && "status" in task);
        task.status = "complete";
      }
      if (scenarioRequests === 3) Object.assign(work, { status: "complete" });
      writeFileSync(continuationState.path, JSON.stringify(boulder));
    }
    if (continuationState && ["loop", "run"].includes(continuationState.kind) && scenarioRequests === 2) writeFileSync(continuationState.path, continuationState.kind === "loop"
      ? JSON.stringify({ status: "complete", goals: [{ status: "complete" }] }) : "- [x] 1. Local hook probe\n");
    if (continuationState?.kind === "run" && scenarioRequests === 3) {
      const path = resolve(continuationState.path, "../../boulder.json");
      const boulder: unknown = JSON.parse(readFileSync(path, "utf8"));
      assert(typeof boulder === "object" && boulder !== null && "works" in boulder && typeof boulder.works === "object" && boulder.works !== null && "probe" in boulder.works);
      const work = boulder.works.probe;
      assert(typeof work === "object" && work !== null && "status" in work && work.status === "active");
      work.status = "complete";
      writeFileSync(path, JSON.stringify(boulder));
    }
    if (continuationState?.kind === "run-mixed" && (scenarioRequests === 2 || scenarioRequests === 3)) {
      const plan = readFileSync(continuationState.path, "utf8");
      writeFileSync(continuationState.path, scenarioRequests === 2
        ? plan.replace("- [ ] 3.", "- [x] 3.") : plan.replace("- [ ] F1.", "- [x] F1."));
    }
    const users = textByRole(body, "user");
    const user = users.at(-1);
    const trigger = user?.trimEnd();
    const childAgent = !textByRole(body, "tool").length && (trigger?.endsWith(childTrigger) ? "scout"
      : trigger?.endsWith(moonshotWorkerTrigger) ? "moonshot-task" : undefined);
    const moonshotWorker = user?.includes(moonshotAssignment) && !isChildTitleRequest(body);
    const goalReview = goalReviewScenario(body, users);
    const goalScenario = goalReview ? undefined : goalScenarioFor(user);
    // Advance only after the real host sends back the preceding tool result.
    const stackFile = trigger?.endsWith(fullStackReadProbe) ? "SKILL.md"
      : stackPlaybookReads.find(({ probe }) => trigger?.endsWith(probe))?.file;
    const stackDirectory = stackFile && textByRole(body).join("\n").match(/^Packaged Superstack directory: (.+)$/m)?.[1];
    if (stackFile) assert(stackDirectory, "The native policy must identify its own directory before reading a bundled file");
    if (trigger?.endsWith(stackAbortProbe) && abortProbe) {
      abortProbe();
      return new Response(new ReadableStream(), { headers: { "content-type": "text/event-stream" } });
    }
    const admissionProbe = trigger?.match(/\bSTACK-SKILL-(URI|FILE|LINK|BATCH-LOCAL|BATCH-URI|AT|COLON|FILEURL|NAMESPACE|PUBLIC|UNKNOWN|SUFFIX)-(\d+)$/);
    const target = join(packageRoot, "skills/arena/SKILL.md");
    const control = join(root, "public-only.txt");
    const admissionPaths: Readonly<Record<string, string>> = {
      URI: "skill://arena",
      FILE: target,
      LINK: join(root, "arena-file-alias"),
      "BATCH-LOCAL": `${control};${target}:raw`,
      "BATCH-URI": "skill://browser;skill://arena:raw",
      AT: `@${target}:raw:1-25`,
      COLON: `:${target}:raw`,
      FILEURL: `${pathToFileURL(target).href}:raw`,
      NAMESPACE: "skill://browser/arena/visible.txt",
      UNKNOWN: "skill://rediscovery-fixture-missing",
      SUFFIX: "arena/SKILL.md:raw",
      PUBLIC: `${control};${control}:raw`,
    };
    const readPath = admissionProbe ? admissionPaths[admissionProbe[1]]
      : trigger?.endsWith(decisionReadProbe) ? `skill://${attackPremiseSkill}`
      : trigger?.endsWith(blastRadiusReadProbe) ? "skill://review-work/references/change-risk.md"
      : trigger?.endsWith(preEditReadProbe) ? preEditPath
      : trigger?.endsWith(moonshotReadProbe) || moonshotWorker ? moonshotPath
      : stackFile ? `${join(JSON.parse(stackDirectory!), stackFile)}:raw` : undefined;
    const mixedPreEdit = trigger?.endsWith(preEditMixedProbe);
    const restrictedPreEdit = trigger?.endsWith(preEditWriteProbe) || mixedPreEdit;
    if (restrictedPreEdit && preEditWriteTarget && hasProviderToolResult(body, "preedit_first") && !hasProviderToolResult(body, "preedit_after")) {
      assert(!existsSync(preEditWriteTarget), "the intercepted edit must not have changed the file");
    }
    const calls = trigger?.endsWith(todoProbe) ? todoCalls
      : trigger?.endsWith(moonshotBenchmarkProbe) ? [
        { id: "moonshot_reference", name: "read", args: { path: `${join(packageRoot, "skills/debugging/references/methodology/benchmark-checklist.md")}:raw` } },
      ]
      : trigger?.endsWith(preEditPreparedProbe) ? [
        { id: "preedit_prepared_read", name: "read", args: { path: `${ordinaryPreEditPath}:raw` } },
        { id: "preedit_prepared_write", name: "write", args: { path: preEditFile, content: "after independent read" } },
      ]
      : trigger?.endsWith(preEditNativeWriteProbe) ? [
        { id: "preedit_native_write", name: "write", args: { path: preEditFile, content: "after native invocation" } },
      ]
      : restrictedPreEdit ? [
        ...(mixedPreEdit ? [{ id: "preedit_gated_read", name: "read", args: { path: preEditPath } }] : []),
        { id: "preedit_first", name: "write", args: { path: preEditFile, content: "before the procedure" } },
        { id: "preedit_after", name: "write", args: { path: preEditFile, content: "after the procedure" } },
      ]
      : goalScenario?.calls;
    const readId = admissionProbe ? `stack_skill_read_${admissionProbe[2]}` : decisionReadId;
    const probeCall = calls?.find(call => !hasProviderToolResult(body, call.id)) ??
      (readPath && !hasProviderToolResult(body, readId)
        ? { id: readId, name: "read", args: { path: readPath } }
        : undefined);
    const historySummary = compactionConversation(body)?.includes(compactFocus);
    const content = goalReview ? JSON.stringify(goalReview.verdict)
      : historySummary ? compactHistory
      : isChildTitleRequest(body) ? "<title>Superstack Child Probe</title>"
      : user?.includes(childAssignment) ? childDone : "SUPER-PROBE";
    const delta = childAgent ? { role: "assistant", tool_calls: [{ index: 0, id: "superstack-child-probe", type: "function", function: {
      name: "task", arguments: JSON.stringify({
        context: "Isolated loopback transport probe; no edits or other side effects.",
        tasks: [{
          agent: childAgent, name: "ModeProbe", task: childAgent === "moonshot-task" ? moonshotAssignment : `superstack ${childAssignment}`,
          solutionSpace: childAgent === "moonshot-task" ? "Read the shipped skill only, then return the receipt." : "Reply once, without using tools or making changes.",
        }],
      }),
    } }] } : probeCall ? { role: "assistant", tool_calls: [{ index: 0, id: probeCall.id, type: "function", function: {
      name: probeCall.name, arguments: JSON.stringify(probeCall.args),
    } }] } : { role: "assistant", content };
    return new Response([
      `data: ${JSON.stringify({ id: "super-probe", object: "chat.completion.chunk", choices: [{ index: 0, delta, finish_reason: null }] })}`,
      `data: ${JSON.stringify({ id: "super-probe", object: "chat.completion.chunk", choices: [{ index: 0, delta: {}, finish_reason: childAgent || probeCall ? "tool_calls" : "stop" }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } })}`,
      'data: [DONE]', "",
    ].join("\n\n"), { headers: { "content-type": "text/event-stream" } });
  },
});
const root = mkdtempSync(join(tmpdir(), "omp-super-host-"));
const packageRoot = resolve(process.env.OMO_SUPER_PROBE_PACKAGE ?? ".");
const providerExtension = resolve("tests/fixtures/super-provider.ts");
const home = join(root, "home");
const configDirName = ".omp";
const agentDir = join(home, configDirName, "agent");
const config = join(root, "config.yml");
mkdirSync(agentDir, { recursive: true });
writeFileSync(config, "goal:\n  enabled: true\n  continuationModes: [interactive]\ncompaction:\n  enabled: false\nmemory:\n  backend: off\n");
const hostEnv = {
  PATH: process.env.PATH, LANG: process.env.LANG ?? "en_US.UTF-8", TMPDIR: process.env.TMPDIR ?? tmpdir(),
  HOME: home, USERPROFILE: home, PI_CONFIG_DIR: configDirName, PI_CODING_AGENT_DIR: agentDir,
  OMO_SUPER_PROBE_BASE_URL: `http://127.0.0.1:${server.port}/v1`,
};
type ToolReceipt = {
  readonly toolName: string;
  readonly toolCallId: string;
  readonly isError: boolean;
  readonly result: unknown;
};
type ControlProbe =
  | { readonly type: "prompt"; readonly message: string; readonly requests?: number | null; readonly notice?: string; readonly local?: true; readonly abort?: true; readonly inspect?: (bodies: readonly unknown[], toolReceipts: readonly ToolReceipt[]) => void }
  | { readonly type: "goal"; readonly op: "create" | "get" | "pause" | "resume"; readonly objective?: string; readonly status: "active" | "paused" | null; readonly inspect?: (goal: unknown) => void }
  | { readonly type: "rpc"; readonly command: () => RpcControl; readonly pushArena?: boolean; readonly inspect?: (data: unknown, bodies: readonly unknown[]) => void };

type RpcControl =
  | { readonly type: "get_available_commands" | "get_state" | "get_entries" | "new_session" }
  | { readonly type: "compact"; readonly customInstructions: string }
  | { readonly type: "switch_session"; readonly sessionPath: string }
  | { readonly type: "navigate_tree"; readonly entryId: string };

interface SavedProfile {
  readonly cwd: string;
  readonly configPath: string;
  readonly sessionPath?: string;
}
interface RunOptions {
  readonly extensionPath?: string;
  readonly flags?: readonly string[];
  readonly continuation?: "loop" | "run" | "run-blocked" | "run-mixed" | "run-native";
  readonly provider?: string;
  readonly model?: string;
  readonly loadSkills?: boolean | "without-reader";
  readonly tools?: readonly string[];
  readonly streamingBehavior?: "steer" | "followUp";
  readonly saved?: SavedProfile;
  readonly forbidDialogs?: true;
}

function run(prompts: readonly (string | ControlProbe)[], flags?: string[], continuation?: RunOptions["continuation"], provider?: string, model?: string, loadSkills?: RunOptions["loadSkills"], tools?: string[], streamingBehavior?: RunOptions["streamingBehavior"]): Promise<string[]> {
  return runRpc(prompts, { flags, continuation, provider, model, loadSkills, tools, streamingBehavior });
}

async function runRpc(prompts: readonly (string | ControlProbe)[], options: RunOptions = {}): Promise<string[]> {
  const { extensionPath = packageRoot, flags = [], continuation, provider, model = defaultProbeModel, loadSkills = false, tools, streamingBehavior, saved, forbidDialogs } = options;
  const offset = requests.length;
  continuationState = undefined;
  scenarioRequests = 0;
  servingModel = provider ? "deepseek-v4-flash-omo-local-probe" : model;
  const cwd = saved?.cwd ?? mkdtempSync(join(root, "workspace-"));
  // An empty --tools allowlist keeps the extensions loaded; --no-tools forbids them.
  const toolSelection = tools?.join(",") ?? (loadSkills === true ? "read" : "");
  const child = Bun.spawn([
    // rpc-ui binds native tool dialogs. A headless run could hide an unintended ask.
    "omp", "--mode", forbidDialogs ? "rpc-ui" : "rpc", ...(forbidDialogs || prompts.some(prompt => typeof prompt !== "string") ? [] : ["--no-ui"]), "--no-extensions", "-e", extensionPath,
    "-e", providerExtension, "--model", `${provider ?? "omo-super-probe"}/${servingModel}`,
    "--cwd", cwd, "--config", saved?.configPath ?? config, "--no-prewalk",
    "--tools", toolSelection, ...(!tools && loadSkills === false ? ["--no-skills"] : []),
    "--no-rules", "--no-title", "--no-lsp",
    ...(saved ? saved.sessionPath ? ["--session", saved.sessionPath] : [] : ["--no-session"]), ...flags,
  ], { cwd, stdin: "pipe", stdout: "pipe", stderr: "pipe", env: {
    ...hostEnv, OMO_SUPER_PROBE_CONTINUATION: continuation ?? "", OMO_SUPER_PROBE_PROVIDER: provider ?? "", OMO_SUPER_PROBE_MODEL: model,
  } });
  const stderr = new Response(child.stderr).text();
  let signal = Promise.withResolvers<void>();
  let expected = "ready";
  let expectedRequests: number | null = 0;
  let requestId = "";
  let controlProbe: ControlProbe | undefined;
  let controlData: unknown;
  let commandUpdate: { readonly arena: boolean; readonly resolve: () => void } | undefined;
  const notices: string[] = [];
  const toolReceipts: ToolReceipt[] = [];
  let failure: unknown;
  const abort = AbortSignal.timeout(60000);
  abort.addEventListener("abort", () => {
    failure = new Error(`OMP host deadline: provider=${provider ?? "omo-super-probe"}, mode=${continuation ?? "ordinary"}, event=${expected}, requests=${scenarioRequests}/${expectedRequests ?? "unchecked"}; prompts=${JSON.stringify(prompts)}`);
    signal.reject(failure);
  }, { once: true });
  const output = (async () => {
    let buffer = "";
    for await (const bytes of child.stdout) {
      buffer += new TextDecoder().decode(bytes);
      for (;;) {
        const end = buffer.indexOf("\n");
        if (end < 0) break;
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 1);
        if (!line.startsWith("{")) continue;
        const event: unknown = JSON.parse(line);
        if (typeof event !== "object" || event === null || !("type" in event)) continue;
        if (forbidDialogs && event.type === "extension_ui_request" && "method" in event &&
          typeof event.method === "string" && dialogMethods.has(event.method)) {
          throw new Error(`Goal interruption unexpectedly requested human input: ${JSON.stringify(event)}`);
        }
        if (event.type === "extension_ui_request" && "method" in event && event.method === "notify" &&
          "message" in event && typeof event.message === "string") notices.push(event.message);
        if (event.type === "tool_execution_end" && "toolName" in event && typeof event.toolName === "string" &&
          "toolCallId" in event && typeof event.toolCallId === "string") {
          toolReceipts.push({
            toolName: event.toolName, toolCallId: event.toolCallId, isError: "isError" in event && event.isError === true,
            result: "result" in event ? event.result : undefined,
          });
        }
        if (event.type === "message_end" && "message" in event && typeof event.message === "object" && event.message !== null && "customType" in event.message && typeof event.message.customType === "string") messageTypes.push(event.message.customType);
        if (event.type === "extension_error") {
          failure = event;
          signal.reject(new Error(JSON.stringify(event)));
        }
        if (event.type === "available_commands_update" && "commands" in event && Array.isArray(event.commands)) {
          if (commandUpdate?.arena === event.commands.some(command => command.name === "skill:arena")) commandUpdate.resolve();
        }
        if (event.type === "message_end" && "message" in event && typeof event.message === "object" && event.message !== null && "stopReason" in event.message && event.message.stopReason === "error") {
          failure = event.message;
          signal.reject(new Error(JSON.stringify(event.message)));
        }
        if (event.type === "super_probe_state" && "kind" in event && typeof event.kind === "string" && "path" in event && typeof event.path === "string") continuationState = { kind: event.kind, path: event.path };
        if (expected === "ready" && event.type === "ready") signal.resolve();
        if (event.type === "response" && "success" in event && event.success === false) {
          failure = event;
          signal.reject(new Error(JSON.stringify(event)));
        } else if (controlProbe && "id" in event && event.id === requestId) {
          if (controlProbe.type === "rpc" && event.type === "response") {
            controlData = "data" in event ? event.data : undefined;
            signal.resolve();
          } else if (controlProbe.type === "goal" && event.type === "response") {
            const data: unknown = "data" in event ? event.data : undefined;
            const goal: unknown = typeof data === "object" && data !== null && "goal" in data ? data.goal : undefined;
            if (controlProbe.status === null ? goal !== null :
              typeof goal !== "object" || goal === null || !("status" in goal) || goal.status !== controlProbe.status) {
              signal.reject(new Error(`Unexpected native goal state: ${JSON.stringify(event)}`));
            } else {
              controlData = goal;
              signal.resolve();
            }
          } else if (controlProbe.type === "prompt" && controlProbe.local) {
            // The host can acknowledge locally consumed input in the RPC
            // response, or after a registered extension command finishes.
            if (event.type === "response" && "data" in event && typeof event.data === "object" &&
              event.data !== null && "agentInvoked" in event.data && event.data.agentInvoked === false) signal.resolve();
            if (event.type === "prompt_result") {
              if ("agentInvoked" in event && event.agentInvoked === false && "status" in event && event.status === "completed") signal.resolve();
              else signal.reject(new Error(`Unexpected local control result: ${JSON.stringify(event)}`));
            }
          }
        }
        // A stop hook can start another run after an RPC agent_end. Check any
        // specified request count only when the host confirms it has settled.
        else if (expected === "session_settled" && event.type === "session_settled") {
          if (expectedRequests !== null && scenarioRequests !== expectedRequests) {
            failure = new Error(`OMP settled with requests=${scenarioRequests}/${expectedRequests}; model=${model}; continuation=${continuation ?? "ordinary"}; prompts=${JSON.stringify(prompts)}`);
            signal.reject(failure);
          } else signal.resolve();
        }
      }
    }
    if (expected !== "finished") signal.reject(new Error(`OMP exited before ${expected}`));
  })().catch(error => {
    failure = error;
    signal.reject(error);
  });
  try {
    await signal.promise;
    for (const [index, prompt] of prompts.entries()) {
      signal = Promise.withResolvers<void>();
      requestId = `prompt-${index}`;
      controlProbe = typeof prompt === "string" ? undefined : prompt;
      controlData = undefined;
      const previousRequests = scenarioRequests;
      const noticeOffset = notices.length;
      const toolOffset = toolReceipts.length;
      expected = controlProbe && (controlProbe.type !== "prompt" || controlProbe.local) ? "local result" : "session_settled";
      expectedRequests = controlProbe?.type === "rpc" || controlProbe?.type === "goal" ? previousRequests
        : controlProbe?.type === "prompt" && controlProbe.local ? controlProbe.requests ?? previousRequests
        : controlProbe?.type === "prompt" && controlProbe.requests !== undefined ? controlProbe.requests
        : continuation === "run" || continuation === "run-mixed" || continuation === "run-native" ? 3 : continuation === "loop" ? 2 : previousRequests + 1;
      const input = controlProbe?.type === "rpc" ? controlProbe.command()
        : controlProbe?.type === "goal"
        ? { type: "goal", op: controlProbe.op, objective: controlProbe.objective }
        : { type: "prompt", message: typeof prompt === "string" ? prompt : prompt.type === "prompt" ? prompt.message : "", ...(streamingBehavior ? { streamingBehavior } : {}) };
      abortProbe = controlProbe?.type === "prompt" && controlProbe.abort
        ? () => child.stdin.write(JSON.stringify({ type: "abort", id: "abort-active-probe" }) + "\n")
        : undefined;
      const pushed = Promise.withResolvers<void>();
      const arena = controlProbe?.type === "rpc" ? controlProbe.pushArena : undefined;
      commandUpdate = arena === undefined ? undefined : { arena, resolve: pushed.resolve };
      child.stdin.write(JSON.stringify({ ...input, id: requestId }) + "\n");
      await signal.promise;
      if (commandUpdate) {
        const metadataTimeout = setTimeout(() => pushed.reject(new Error(`No command update for ${JSON.stringify(input)} with arena=${arena}`)), 6000);
        try { await pushed.promise; }
        finally { clearTimeout(metadataTimeout); }
      }
      if (failure) throw new Error(JSON.stringify(failure));
      const bodies = requests.slice(offset + previousRequests);
      if (expected === "local result") {
        // Compact is a side request that can summarize history, split-turn
        // context and the display preview separately; every other control is local.
        if (input.type !== "compact") assert.equal(scenarioRequests, expectedRequests, `unexpected model request count for ${JSON.stringify(input)}`);
        if (controlProbe?.type === "rpc") controlProbe.inspect?.(controlData, bodies);
        if (controlProbe?.type === "goal") controlProbe.inspect?.(controlData);
      }
      if (controlProbe?.type === "prompt") controlProbe.inspect?.(bodies, toolReceipts.slice(toolOffset));
      const notice = controlProbe?.type === "prompt" ? controlProbe.notice : undefined;
      if (notice) assert(notices.slice(noticeOffset).some(message => message.includes(notice)), JSON.stringify(notices));
    }
    if (continuation === "run-blocked" || continuation === "run-mixed") {
      const plan = readFileSync(join(cwd, "doc/plans/probe.md"), "utf8");
      assert.equal([...plan.matchAll(/^- \[~\] /gm)].length, continuation === "run-blocked" ? 1 : 2);
      if (continuation === "run-mixed") {
        assert(!/^- \[ \] (?:3|F1)\. /m.test(plan));
        assert(plan.includes("- [ ] 1. Example only"));
      } else assert(!/^- \[ \] /m.test(plan));
      const boulder = JSON.parse(readFileSync(join(cwd, "doc/boulder.json"), "utf8"));
      assert.equal(boulder.works.probe.status, "active", "the hook must not label unmet work complete or mutate durable state");
    }
    expected = "finished";
  } finally {
    abortProbe = undefined;
    child.kill();
    await child.exited;
    await output;
    const errors = await stderr;
    if (expected !== "finished" && errors) console.error(errors);
    if (!saved) rmSync(cwd, { recursive: true, force: true });
  }
  return requests.slice(offset).map(body => textByRole(body, "system", "developer").join("\n"));
}

function providerMessages(body: unknown): readonly unknown[] {
  assert(typeof body === "object" && body !== null && "messages" in body && Array.isArray(body.messages));
  return body.messages;
}

function wireContentText(content: unknown): string | undefined {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return undefined;
  return content.flatMap((block: unknown) =>
    typeof block === "object" && block !== null && "text" in block && typeof block.text === "string" ? [block.text] : []).join("\n");
}

function textByRole(body: unknown, ...roles: string[]): string[] {
  return providerMessages(body).flatMap(message => {
    if (typeof message !== "object" || message === null || !("role" in message) || !("content" in message) ||
      (roles.length && !roles.includes(String(message.role)))) return [];
    const text = wireContentText(message.content);
    return text === undefined ? [] : [text];
  });
}

function goalScenarioFor(userMessage: string | undefined): GoalScenario | undefined {
  return Object.values(goalScenarios).find(scenario => userMessage?.trimEnd().endsWith(scenario.userText));
}

function goalReviewScenario(body: unknown, users = textByRole(body, "user")): GoalScenario | undefined {
  // A side request adds its own user message and drops the main tool catalog.
  // Bind it to the latest fixture turn in history, not to the assessment prose.
  for (const user of users.slice(0, -1).reverse()) {
    const scenario = goalScenarioFor(user);
    if (scenario) return offeredTools(body).length === 0 ? scenario : undefined;
  }
}

function hasProviderToolResult(body: unknown, id: string): boolean {
  return providerMessages(body).some(message =>
    typeof message === "object" && message !== null && "role" in message && message.role === "tool" &&
    "tool_call_id" in message && message.tool_call_id === id);
}

function compactionConversation(body: unknown): string | undefined {
  // Local soft compaction sends each summary as one user message containing
  // serialized history, not as a continuation with the live message roles.
  const users = textByRole(body, "user");
  return users.length === 1 && !textByRole(body, "assistant", "tool").length &&
    users[0]?.trimStart().startsWith("<conversation>") ? users[0] : undefined;
}

function isChildTitleRequest(body: unknown): boolean {
  return textByRole(body, "user").some(text => text.includes(childAssignment)) &&
    textByRole(body, "system", "developer").some(text =>
      text.startsWith("# Task\n") && text.includes("<title>") && text.includes("</title>"));
}

function offeredTools(request: unknown): string[] {
  assert(request && typeof request === "object");
  if (!("tools" in request) || request.tools === undefined) return [];
  assert(Array.isArray(request.tools));
  return request.tools.map((tool: unknown) => {
    assert(typeof tool === "object" && tool !== null && "function" in tool);
    const definition = tool.function;
    assert(typeof definition === "object" && definition !== null && "name" in definition && typeof definition.name === "string");
    return definition.name;
  }).sort();
}

const stackMarker = "<omp-superstack-policy>";
const nativeStackDirectory = `[Skill directory: ${join(packageRoot, "skills", "superstack")}]`;
const stackBody = readFileSync(join(packageRoot, "skills", "superstack", "SKILL.md"), "utf8").replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "").trim();
let stackPolicyBytes = 0;

function assertStackPolicy(body: unknown, active: boolean, label: string): void {
  const delivered = textByRole(body).join("\n");
  assert.equal(delivered.split(stackMarker).length - 1, active ? 1 : 0, `Superstack policy: ${label}`);
  if (active) {
    const close = "</omp-superstack-policy>";
    const start = delivered.indexOf(stackMarker);
    const end = delivered.indexOf(close, start);
    assert(end > start, `routing must have a complete policy envelope: ${label}`);
    const policy = delivered.slice(start, end + close.length);
    assert(!policy.includes("skill://superstack"), `compact routing must not delegate package identity to a skill alias: ${label}`);
    const bytes = Buffer.byteLength(policy);
    assert(bytes * 4 <= Buffer.byteLength(stackBody), `automatic routing must not ship the full routing table: ${label}`);
    stackPolicyBytes = Math.max(stackPolicyBytes, bytes);
  }
}

function stackTurn(message: string, active: boolean, inspect?: (body: unknown) => void): ControlProbe {
  return { type: "prompt", message, inspect: bodies => {
    assert.equal(bodies.length, 1, `expected one provider turn for ${message.slice(0, 100)}`);
    assertStackPolicy(bodies[0], active, message.slice(0, 100));
    inspect?.(bodies[0]);
  } };
}

function localTurn(message: string): ControlProbe {
  return { type: "prompt", message, local: true };
}

async function checkStackTransport(): Promise<void> {
  const flags = ["--offline", "--skills", "superstack"];
  const options = { flags: [...flags, "--omo-ultrawork-disabled"], loadSkills: "without-reader", model: "gemini-4-argon" } as const;
  const nativeArgs = "SUPERSTACK-NATIVE-ARGUMENT";
  const nativeStackHeader = '[IMPORTANT: User invoked the "superstack" skill; follow its instructions. Full skill below.]';
  const nativeBody = (body: unknown) => {
    const delivered = textByRole(body, "user").join("\n");
    assert.equal(delivered.split(nativeStackDirectory).length - 1, 1, "native skill must resolve the installed directory exactly once");
    assert(delivered.includes(`User: ${nativeArgs}`), "native skill must carry its argument through OMP");
    const start = delivered.indexOf(nativeStackHeader);
    assert(start >= 0, "the current native invocation must retain its native envelope");
    const shipped = delivered.slice(start + nativeStackHeader.length, delivered.indexOf(nativeStackDirectory))
      .trimEnd().replace(/\r?\n---$/, "");
    assert.equal(shipped.trim(), stackBody, "explicit native invocation must deliver the entire skill without a reader");
  };
  const offset = messageTypes.length;
  let tools: string[] = [];
  await runRpc([
    { type: "rpc", command: () => ({ type: "get_available_commands" }), inspect: data => {
      assert(typeof data === "object" && data !== null && "commands" in data && Array.isArray(data.commands));
      const commands: unknown[] = data.commands;
      const stackCommands = commands.flatMap(entry =>
        typeof entry === "object" && entry !== null && "source" in entry && entry.source === "extension" &&
        "name" in entry && typeof entry.name === "string" && /^superstack(?:$|-)/.test(entry.name) ? [{ name: entry.name,
          subcommands: "subcommands" in entry && Array.isArray(entry.subcommands) ? entry.subcommands : [] }] : []);
      assert.deepEqual(stackCommands.map(entry => entry.name), ["superstack"], "exactly one extension command must be discoverable");
      assert(!stackCommands[0]?.subcommands?.length, "Superstack must not register subcommands");
    } },
    stackTurn('What does "/superstack" mean?', false, body => { tools = offeredTools(body); }),
    stackTurn("Explain this with superstack, without edits.", true),
    stackTurn("Explain `superstack` without activating it.", false),
    localTurn("/superstack"),
    stackTurn("SUPERSTACK-REGISTERED-FOLLOWUP", true, body => {
      assert.deepEqual(offeredTools(body), tools, "mode activation must not grant tools");
      assert(!textByRole(body).join("\n").includes("<omp-ulw-policy>"), "stack must not arm SUPER");
    }),
    localTurn("/superstack off"),
    stackTurn("SUPERSTACK-OFF-FOLLOWUP", false),
    stackTurn("/superstack SUPERSTACK-SLASH-ARGUMENT mentions /eval-integrity", true, body => {
      assert(textByRole(body, "user").some(text => text.includes("SUPERSTACK-SLASH-ARGUMENT")), "slash command must forward its argument");
      assert(!textByRole(body).join("\n").includes("<omp-eval-integrity-pointer>"), "a task mentioning a skill must not run its command");
    }),
    localTurn("/superstack off"),
    localTurn("superstack"),
    stackTurn("SUPERSTACK-BARE-FOLLOWUP", true),
    localTurn("superstack off"),
    stackTurn("superstack off by one SUPERSTACK-EXACT-OFF", true, body => {
      assert(textByRole(body, "user").some(text => text.includes("off by one SUPERSTACK-EXACT-OFF")), "non-control arguments must reach the provider");
    }),
    localTurn("/superstack off"),
    stackTurn(`/skill:superstack ${nativeArgs}`, false, body => {
      nativeBody(body);
      assert.deepEqual(offeredTools(body), tools, "native skill must not grant tools");
    }),
    stackTurn("SUPERSTACK-NATIVE-FOLLOWUP", true, body => {
      const delivered = textByRole(body, "user").join("\n");
      assert(!delivered.includes(nativeStackDirectory), "the earlier native skill envelope must not survive as a stale pointer");
      assert(delivered.includes(nativeArgs), "stripping the old skill envelope must preserve the earlier user argument");
    }),
    localTurn("/skill:superstack off"),
    stackTurn("SUPERSTACK-NATIVE-OFF-FOLLOWUP", false),
    localTurn("/skill:superstack"),
    stackTurn("SUPERSTACK-NATIVE-ON-FOLLOWUP", true),
    { type: "goal", op: "get", status: null },
  ], options);
  assert.equal(messageTypes.slice(offset).filter(type => type === "skill-prompt").length, 1, "only native dispatch should submit a native skill message");
  assert(!messageTypes.slice(offset).some(type => nativeNotices.includes(type)),
    "stack must not inject OMP magic keywords");

  const magicOff = join(root, "superstack-magic-off.yml");
  writeFileSync(magicOff, "magicKeywords:\n  enabled: false\n");
  await runRpc([
    stackTurn("Explain this with superstack, without edits.", false),
    stackTurn("/superstack Explain the same example.", true),
  ], { ...options, flags: [...options.flags, "--config", magicOff] });

  await runRpc([
    stackTurn("superstack SUPERSTACK-DISABLED-BARE", false),
    stackTurn(`/skill:superstack ${nativeArgs}`, false, nativeBody),
    stackTurn("SUPERSTACK-DISABLED-FOLLOWUP", false),
  ], { flags: [...flags, "--omo-ulw-workflows-disabled"], loadSkills: "without-reader" });

  const alias = join(root, "superkit-link");
  symlinkSync(packageRoot, alias, "dir");
  await runRpc([
    stackTurn(`/skill:superstack ${nativeArgs}`, false, body => {
      const text = textByRole(body, "user").join("\n");
      assert(text.includes(stackBody) && text.includes(`User: ${nativeArgs}`));
    }),
    stackTurn("SUPERSTACK-LINKED-FOLLOWUP", true),
    localTurn("/skill:superstack off"),
    stackTurn("SUPERSTACK-LINKED-OFF", false),
  ], { ...options, extensionPath: alias });

  for (const [file, expected, prompt] of [
    ["SKILL.md", stackBody, `Use the full playbook table to choose a procedure. ${fullStackReadProbe}`],
    ...stackPlaybookReads.map(({ file, task, probe }) => [
      file, readFileSync(join(packageRoot, "skills", "superstack", file), "utf8").trim(), `${task} ${probe}`,
    ] as const),
  ] as const) {
    await runRpc([{
      type: "prompt", message: `/superstack ${prompt}`,
      requests: 2, inspect: ([initial, result], receipts) => {
        assertStackPolicy(initial, true, `${file} before read`);
        assertStackPolicy(result, true, `${file} after read`);
        assert(!textByRole(initial).join("\n").includes(expected), "the bundled body must not be preloaded");
        assert.deepEqual(receipts.map(({ toolName, isError }) => [toolName, isError]), [["read", false]]);
        assert(textByRole(result, "tool").some(text => text.includes(expected)),
          `the native read must return the shipped ${file} to the provider`);
      },
    }], { flags, tools: ["read"] });
  }

  const shadowWorkspace = mkdtempSync(join(root, "superstack-shadow-"));
  const shadow = join(shadowWorkspace, ".omp", "skills", "superstack");
  mkdirSync(shadow, { recursive: true });
  const projectBody = "Project-owned Superstack, not the packaged policy.";
  writeFileSync(join(shadow, "SKILL.md"), `---\nname: superstack\ndescription: Local fixture.\n---\n\n${projectBody}\n`);
  const unavailable = (body: unknown) => {
    const delivered = textByRole(body).join("\n");
    assert(delivered.includes("The packaged Superstack skill is not admitted by native OMP"));
    assert(!delivered.includes("Packaged Superstack directory:"));
  };
  await runRpc([
    stackTurn("/superstack Choose a playbook.", true, unavailable),
    localTurn("/superstack off"),
    stackTurn("/skill:superstack Inspect the project skill.", false,
      body => assert(textByRole(body, "user").join("\n").includes(projectBody))),
  ], { flags: ["--offline"], tools: ["read"], saved: { cwd: shadowWorkspace, configPath: config } });
  await runRpc([stackTurn("/superstack Choose a playbook.", true, unavailable)],
    { flags: ["--offline", "--no-skills"], tools: ["read"] });
}

function sessionLeaf(data: unknown): string {
  assert(typeof data === "object" && data !== null && "leafId" in data && typeof data.leafId === "string", "saved RPC session must expose a real leaf");
  return data.leafId;
}

async function checkSavedStack(): Promise<void> {
  const cwd = mkdtempSync(join(root, "superstack-saved-"));
  const configPath = join(cwd, "saved.yml");
  writeFileSync(configPath, [
    "goal:", "  enabled: true", "  continuationModes: [interactive]",
    "compaction:", "  enabled: true", "  methodOrder: [soft]", "  keepRecentTokens: 32",
    "memory:", "  backend: off", "",
  ].join("\n"));
  const objective = "SUPERSTACK-INDEPENDENT-PAUSED-GOAL";
  let pausedId = "";
  const sameGoal = (goal: unknown) => {
    assert(typeof goal === "object" && goal !== null && "id" in goal && typeof goal.id === "string" &&
      "objective" in goal && goal.objective === objective, "Superstack must leave the independent goal intact");
    if (pausedId) assert.equal(goal.id, pausedId, "Superstack must not replace the paused goal");
    else pausedId = goal.id;
  };
  let sessionPath = "";
  let beforeOn = "";
  let whileOn = "";
  let afterOff = "";
  let persistedSummary = "";
  const flags = ["--offline", "--skills", "superstack,arena"];
  const filler = "History for a real local compaction. ".repeat(80);
  await runRpc([
    stackTurn(`SUPERSTACK-SAVE-BEFORE-ON\n${filler}`, false),
    { type: "rpc", command: () => ({ type: "get_entries" }), inspect: data => { beforeOn = sessionLeaf(data); } },
    localTurn("/superstack"),
    stackTurn(`SUPERSTACK-SAVE-ON\n${filler}`, true),
    stackTurn("SUPERSTACK-SAVE-ON-FOLLOWUP", true),
    { type: "goal", op: "get", status: null },
    { type: "goal", op: "create", objective, status: "active", inspect: sameGoal },
    { type: "goal", op: "pause", status: "paused", inspect: sameGoal },
    { type: "rpc", command: () => ({ type: "compact", customInstructions: compactFocus }), inspect: (data, bodies) => {
      const summaries = bodies.map(compactionConversation);
      assert(summaries.every(text => text !== undefined), "compaction must not dispatch an ordinary model turn");
      assert(summaries.some(text => text?.includes(compactFocus) && text.includes("SUPERSTACK-SAVE-BEFORE-ON")),
        "compaction must send the older fixture conversation to the summarizer with the requested focus");
      assert(typeof data === "object" && data !== null && "summary" in data && typeof data.summary === "string" &&
        data.summary.includes(compactHistory), "the compact response must incorporate the focused history summary, not an ordinary reply");
      persistedSummary = data.summary;
    } },
    { type: "rpc", command: () => ({ type: "get_state" }), inspect: data => {
      assert(typeof data === "object" && data !== null && "autoCompactionEnabled" in data && data.autoCompactionEnabled === true,
        "restoration must be exercised in a profile with compaction enabled");
      assert("sessionFile" in data && typeof data.sessionFile === "string" && data.sessionFile, "profile must save its session");
      const location = relative(root, data.sessionFile);
      assert(location && !location.startsWith(".."), "session file must stay inside the isolated home/workspace");
      sessionPath = data.sessionFile;
      const rows = readFileSync(sessionPath, "utf8").trimEnd().split("\n").map(line => JSON.parse(line));
      assert.deepEqual(rows.filter(row => row.type === "compaction").map(row => row.summary), [persistedSummary],
        "require exactly one compaction record on disk with the successful summary before reopening OMP");
    } },
  ], { saved: { cwd, configPath }, flags, loadSkills: true });

  // A fresh OMP process must restore the on state from the compacted file.
  const saved = { cwd, configPath, sessionPath };
  await runRpc([
    { type: "goal", op: "get", status: "paused", inspect: sameGoal },
    stackTurn("SUPERSTACK-RESUME-AFTER-COMPACTION", true, body => {
      const delivered = textByRole(body).join("\n");
      assert(delivered.includes(compactHistory), "reopening OMP must replay the persisted compaction summary");
      assert(offeredTools(body).includes("read"), "exercise restored routing with a reader available");
    }),
    { type: "rpc", command: () => ({ type: "get_entries" }), inspect: data => { whileOn = sessionLeaf(data); } },
    stackTurn("/eval-integrity SUPERSTACK-SPECIALIST-ARGUMENT", false, body => {
      const delivered = textByRole(body).join("\n");
      assert.equal(delivered.split("<omp-eval-integrity-pointer>").length - 1, 1, "explicit specialist must retain its existing pointer once");
      assert(delivered.includes(join(packageRoot, "skills", "eval-integrity", "SKILL.md")));
      assert(textByRole(body, "user").some(text => text.includes("SUPERSTACK-SPECIALIST-ARGUMENT")));
    }),
    stackTurn("SUPERSTACK-AFTER-SPECIALIST", true),
    localTurn("/superstack off"),
    stackTurn("SUPERSTACK-SAVE-OFF", false),
    { type: "goal", op: "get", status: "paused", inspect: sameGoal },
    { type: "rpc", command: () => ({ type: "get_entries" }), inspect: data => { afterOff = sessionLeaf(data); } },
    { type: "rpc", command: () => ({ type: "navigate_tree", entryId: beforeOn }) },
    stackTurn("SUPERSTACK-BRANCH-BEFORE-ON", false),
    { type: "rpc", command: () => ({ type: "navigate_tree", entryId: whileOn }), pushArena: true },
    stackTurn("SUPERSTACK-BRANCH-WHILE-ON", true),
    { type: "rpc", command: () => ({ type: "navigate_tree", entryId: afterOff }), pushArena: false },
    stackTurn("SUPERSTACK-BRANCH-AFTER-OFF", false),
    { type: "rpc", command: () => ({ type: "navigate_tree", entryId: whileOn }) },
    stackTurn("SUPERSTACK-BEFORE-NEW-SESSION", true),
    { type: "rpc", command: () => ({ type: "new_session" }), inspect: data => {
      assert.deepEqual(data, { cancelled: false }, "OMP must open a distinct new session");
    } },
    stackTurn("SUPERSTACK-IN-NEW-SESSION", false),
    { type: "goal", op: "get", status: null },
    { type: "rpc", command: () => ({ type: "switch_session", sessionPath }) },
    { type: "rpc", command: () => ({ type: "navigate_tree", entryId: afterOff }) },
    stackTurn("SUPERSTACK-RESTORED-OFF", false),
    { type: "goal", op: "get", status: "paused", inspect: sameGoal },
  ], { saved, flags, loadSkills: true });

  await runRpc([
    { type: "rpc", command: () => ({ type: "navigate_tree", entryId: whileOn }) },
    stackTurn("SUPERSTACK-SAVED-ON-BUT-DISABLED", false),
    { type: "goal", op: "get", status: "paused", inspect: sameGoal },
  ], { saved, flags: [...flags, "--omo-ulw-workflows-disabled"], loadSkills: true });
}

async function checkStackChild(): Promise<void> {
  const configPath = join(root, "superstack-child.yml");
  writeFileSync(configPath, [
    "async:", "  enabled: false",
    "task:", "  batch: true", "  isolation:", "    enabled: false", "  completionProbe: false",
    "  speculativeLaunch: false", "  prewalk: false", "  enableLsp: false", "  maxRecursionDepth: 1",
    "  agentPrewalk: {}", "  agentAdvisor: {}", "  agentModelOverrides:",
    `    scout: omo-super-probe/${defaultProbeModel}`, `    moonshot-task: omo-super-probe/${defaultProbeModel}`,
    "compaction:", "  enabled: false", "memory:", "  backend: off", "",
  ].join("\n"));
  for (const message of [childTrigger, moonshotWorkerTrigger]) {
    const readsSkill = message === moonshotWorkerTrigger;
    await runRpc([
      localTurn("/superstack"),
      { type: "prompt", message, requests: readsSkill ? 5 : 4, inspect: bodies => {
        const [title] = bodies.filter(isChildTitleRequest);
        const turns = bodies.filter(body => !isChildTitleRequest(body));
        assert.equal(turns.length, readsSkill ? 4 : 3, "the native delegation-title request is not a child or parent turn");
        assertStackPolicy(title, false, "delegation title");
        const [parent, child] = turns;
        const result = turns.at(-1);
        assertStackPolicy(parent, true, "parent before child");
        assert(offeredTools(parent).includes("task"), "native task tool must actually be available for the child probe");
        assert(textByRole(child, "user").some(text => text.includes(childAssignment)), "a real child must receive the assignment");
        assertStackPolicy(child, false, "native child");
        if (readsSkill) {
          const worker = textByRole(child).join("\n");
          assert(worker.includes("# Moonshot Engineering worker") && worker.includes("Implicit invariant audit"),
            "the native worker must receive its new mode-specific instructions");
          assert(textByRole(turns[2], "tool").some(text => text.includes("### Mode 4: Implicit invariant audit")),
            "the worker must be able to read the shipped Moonshot Engineering skill");
        }
        assert(textByRole(result, "tool").some(text => text.includes(childDone)), "native task must return the child's result to the parent");
        assertStackPolicy(result, true, "parent after child");
      } },
    ], { flags: ["--offline", "--no-ui", "--config", configPath], tools: ["task", "read"] });
  }
}

async function checkSuperstackSkillGate(): Promise<void> {
  symlinkSync(join(packageRoot, "skills/arena/SKILL.md"), join(root, "arena-file-alias"));
  writeFileSync(join(root, "public-only.txt"), "INDEPENDENT-READ-SENTINEL");
  const catalog = (open: boolean): ControlProbe => ({
    type: "rpc", command: () => ({ type: "get_available_commands" }), inspect: data => {
      assert(typeof data === "object" && data !== null && "commands" in data && Array.isArray(data.commands));
      const names = new Set(data.commands.map((command: { name: string }) => command.name));
      for (const name of stackSkillNames) assert.equal(names.has(`skill:${name}`), open, `catalog: ${name}`);
      for (const name of ["refactor", "unslop"]) assert.equal(names.has(name), open, `short command: ${name}`);
      for (const name of ["superstack", "skill:superstack", "skill:moonshot", "skill:browser"]) assert(names.has(name), name);
    },
  });
  const read = (path: string, n: number, open: boolean, requests: number, keyword = false, body = "# Arena"): ControlProbe => ({
    type: "prompt", message: `Probe the read${keyword ? " using superstack" : ""} without performing any skill actions. STACK-SKILL-${path}-${n}`,
    requests, inspect: (bodies, receipts) => {
      assert.equal(bodies.length, 2);
      const output = textByRole(bodies[1], "tool").at(-1) ?? "";
      assert.deepEqual(receipts.map(r => [r.toolName, r.isError]), [["read", !open]], `${path}: ${output.slice(0, 500)}`);
      if (open) assert(output.includes(body), "the native reader must deliver the admitted content");
      else assert(output.includes("requires Superstack") && !output.includes(body), `OFF must deny the ${path} read before content reaches the model`);
    },
  });
  await runRpc([
    catalog(false),
    localTurn("/skill:arena Inspect only."),
    localTurn("/refactor Inspect only."),
    stackTurn("Refactor the parser without changing its behavior.", false, body => {
      assert(!textByRole(body).join("\n").includes("<omp-refactor-pointer>"), "ordinary language must not select a gated skill");
    }),
    read("URI", 1, false, 3),
    read("FILE", 2, false, 5),
    read("LINK", 3, false, 7),
    localTurn("/superstack"),
    catalog(true),
    stackTurn("/skill:arena Review the isolated fixture.", false, body => {
      assert(textByRole(body, "user").some(text => text.includes("# Arena")), "the native skill works after enabling Superstack");
    }),
    read("URI", 4, true, 10),
    localTurn("/superstack off"),
    catalog(false),
    localTurn("/skill:arena Inspect only."),
    read("URI", 5, false, 12),
    read("URI", 6, true, 14, true),
    catalog(false),
    localTurn("/superstack"),
    { type: "rpc", command: () => ({ type: "new_session" }) },
    catalog(false),
    stackTurn("/skill:superstack Compare the evidence without edits.", false),
    catalog(true),
  ], { flags: ["--offline"], loadSkills: true });
  const blockedForms = ["BATCH-LOCAL", "BATCH-URI", "AT", "COLON", "FILEURL"];
  await runRpc([
    ...blockedForms.map((form, i) => read(form, i + 20, false, 2 * (i + 1))),
    read("PUBLIC", 25, true, 12, false, "INDEPENDENT-READ-SENTINEL"),
    {
      type: "prompt", message: `Use superstack to evaluate this request. ${stackAbortProbe}`, abort: true,
      inspect: ([body]) => assertStackPolicy(body, true, "keyword grant admitted before abort"),
    },
    catalog(false),
    read("URI", 26, false, 15),
  ], { flags: ["--offline"], loadSkills: true });

  const cwd = mkdtempSync(join(root, "independent-command-"));
  const unrelated = join(cwd, "unrelated.ts");
  writeFileSync(unrelated, `import { InternalUrlRouter } from "@oh-my-pi/pi-coding-agent/internal-urls";
    export default pi => {
      pi.registerCommand("refactor", {
        description: "Unrelated fixture command",
        handler(_args, ctx) { ctx.ui.notify("UNRELATED-REFACTOR-HANDLED", "info"); }
      });
      pi.registerCommand("completion-probe", {
        description: "Inspect native skill URI completions",
        async handler(_args, ctx) {
          const names = (await InternalUrlRouter.instance().complete("skill", "")).map(x => x.value);
          ctx.ui.notify("COMPLETION-ARENA=" + names.includes("arena") + ";BROWSER=" + names.includes("browser"), "info");
        }
      });
    };`);
  const browser = join(cwd, ".omp", "skills", "browser");
  mkdirSync(join(browser, "arena"), { recursive: true });
  writeFileSync(join(browser, "SKILL.md"), "---\nname: browser\ndescription: Independent fixture\n---\nFixture");
  writeFileSync(join(browser, "arena", "visible.txt"), "INDEPENDENT-NESTED-MEMBER");
  await runRpc([
    { type: "prompt", message: "/refactor Inspect only.", local: true, notice: "UNRELATED-REFACTOR-HANDLED" },
    read("NAMESPACE", 27, true, 2, false, "INDEPENDENT-NESTED-MEMBER"),
    {
      type: "prompt", message: "Read a genuinely missing skill. STACK-SKILL-UNKNOWN-28", requests: 4,
      inspect: (_bodies, receipts) => assert.deepEqual(receipts.map(r => [r.toolName, r.isError]), [["read", true]]),
    },
    { type: "prompt", message: "/completion-probe", local: true, notice: "COMPLETION-ARENA=false;BROWSER=true" },
    localTurn("/superstack"),
    { type: "prompt", message: "/completion-probe", local: true, notice: "COMPLETION-ARENA=true;BROWSER=true" },
  ], { flags: ["--offline", "-e", unrelated], loadSkills: true, saved: { cwd, configPath: config } });
  await runRpc([read("SUFFIX", 29, false, 2)], {
    flags: ["--offline"], loadSkills: true, saved: { cwd: packageRoot, configPath: config },
  });
}

async function checkSuperstack(): Promise<void> {
  const policy = readFileSync(join(packageRoot, "skills", preEditSkill, "SKILL.md"), "utf8")
    .replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "").trim();
  const assertStartup = (body: unknown, open: boolean) => {
    const system = textByRole(body, "system", "developer").join("\n");
    const catalog = /<skills>\s*([\s\S]*?)<\/skills>/.exec(system);
    assert(!catalog?.[1].trim(), "bundled skills must not be advertised in the startup catalog");
    assert.equal(system.includes(`- ${preEditPath}:`), open, "the pstack pre-edit route follows Superstack admission");
    assert(!system.includes(policy), "the pre-edit body must not be injected");
  };
  await runRpc([
    { type: "rpc", command: () => ({ type: "get_available_commands" }), inspect: data => {
      assert(typeof data === "object" && data !== null && "commands" in data && Array.isArray(data.commands));
      const names = new Set(data.commands.map((command: { name: string }) => command.name));
      for (const name of decisionPrinciples) {
        assert(!names.has(`skill:${name}`), `the native catalog must hide ${name} while off`);
        assert(!names.has(`skill:${name.slice("principle-".length)}`), `the native catalog must not list the retired alias for ${name}`);
      }
    } },
    stackTurn("What is 2 + 2?", false, body => assertStartup(body, false)),
    localTurn("/superstack"),
    {
      type: "prompt", message: `중복 등록 때문에 요청이 두 번 전송되는 버그를 고쳐줘. ${preEditReadProbe}`,
      requests: 3, inspect: ([initial, result], receipts) => {
        assertStackPolicy(initial, true, "implementation before pre-edit read");
        assertStartup(initial, true);
        assert(!textByRole(initial).join("\n").includes(policy));
        assert.deepEqual(receipts.map(({ toolName, isError }) => [toolName, isError]), [["read", false]]);
        assert(textByRole(result, "tool").some(text => text.includes(policy)), "the native read must deliver the full hidden procedure");
      },
    },
  ], { flags: ["--offline"], loadSkills: true });

  const flags = ["--offline", "--skills", preEditSkill];
  await runRpc([localTurn("/superstack"), {
    type: "prompt", message: `Verify the edit decision using the admitted pre-edit skill. ${preEditReadProbe}`,
    requests: 2, inspect: ([initial, result], receipts) => {
      const system = textByRole(initial, "system", "developer").join("\n");
      assert(system.includes(`- ${preEditPath}:`), "a restricted catalog must route through the admitted canonical ID");
      assert.deepEqual(receipts.map(({ toolName, isError }) => [toolName, isError]), [["read", false]]);
      assert(textByRole(result, "tool").some(text => text.includes(policy)), "one native read must return the full procedure");
    },
  }], { flags, tools: ["read"] });

  const cwd = mkdtempSync(join(root, "pre-edit-write-only-"));
  preEditWriteTarget = join(cwd, preEditFile);
  try {
    const independentProcedure = readFileSync(join(packageRoot, "skills/programming/references/pre-edit.md"), "utf8").trim();
    const ordinaryFlags = ["--offline", "--skills", `${preEditSkill},programming`];
    for (const withReader of [false, true]) {
      await runRpc([{
        type: "prompt",
        message: `Edit the local fixture without enabling a mode. ${withReader ? preEditMixedProbe : preEditWriteProbe}`,
        requests: withReader ? 4 : 3,
        inspect: (bodies, receipts) => {
          assertStackPolicy(bodies.at(-1), false, "ordinary pre-edit");
          if (withReader) assert(textByRole(bodies[0]).join("\n").includes(ordinaryPreEditPath));
          assert.deepEqual(receipts.map(({ toolName, isError }) => [toolName, isError]),
            [...(withReader ? [["read", true]] : []), ["write", true], ["write", false]]);
          const blocked = textByRole(bodies.at(-1), "tool").join("\n");
          assert(blocked.includes(independentProcedure) && !blocked.includes(policy), "only the independent pre-edit guidance is delivered");
        },
      }], { flags: ordinaryFlags, tools: withReader ? ["read", "write"] : ["write"], saved: { cwd, configPath: config } });
      assert.equal(readFileSync(preEditWriteTarget, "utf8"), "after the procedure");
      rmSync(preEditWriteTarget);
    }
    await runRpc([{
      type: "prompt", message: `Read the independent procedure, then edit the local fixture. ${preEditPreparedProbe}`,
      requests: 3,
      inspect: (_bodies, receipts) => assert.deepEqual(receipts.map(({ toolName, isError }) => [toolName, isError]),
        [["read", false], ["write", false]], "the independent native read should satisfy the ordinary edit gate"),
    }], { flags: ordinaryFlags, tools: ["read", "write"], saved: { cwd, configPath: config } });
    assert.equal(readFileSync(preEditWriteTarget, "utf8"), "after independent read");
    rmSync(preEditWriteTarget);
    await runRpc([{
      type: "prompt", message: `Edit the local fixture with Superstack off. ${preEditNativeWriteProbe}`,
      requests: 2, inspect: (bodies, receipts) => {
        assert.deepEqual(receipts.map(({ toolName, isError }) => [toolName, isError]), [["write", true]]);
        assert(!textByRole(bodies[1], "tool").some(text => text.includes(policy)), "OFF must not leak the pre-edit skill");
        assert(!existsSync(preEditWriteTarget!), "gating a skill must not weaken the write-only pre-edit check");
      },
    }], { flags, tools: ["write"], saved: { cwd, configPath: config } });
    await runRpc([
      stackTurn("What is 2 + 2?", false, body => {
        assert(!textByRole(body).join("\n").includes(policy), "a write-only question must not preload the procedure");
      }),
      localTurn("/superstack"),
      {
        type: "prompt", message: `Edit the local fixture. ${preEditWriteProbe}`,
        requests: 4, inspect: ([initial, blocked], receipts) => {
          assert(offeredTools(initial).includes("write") && !offeredTools(initial).includes("read"));
          assert(!textByRole(initial).join("\n").includes(policy), "the procedure must arrive only at the edit boundary");
          assert.deepEqual(receipts.map(({ toolName, isError }) => [toolName, isError]), [["write", true], ["write", false]]);
          assert(textByRole(blocked, "tool").some(text => text.includes(policy)), "the blocked edit must deliver the full procedure");
        },
      },
    ], { flags, tools: ["write"], saved: { cwd, configPath: config } });
    assert.equal(readFileSync(preEditWriteTarget, "utf8"), "after the procedure");
    await runRpc([localTurn("/superstack"), {
      type: "prompt", message: `/skill:${preEditSkill} Edit the local fixture. ${preEditNativeWriteProbe}`,
      requests: 2, inspect: ([initial], receipts) => {
        assert(textByRole(initial, "user").some(text => text.includes(policy)));
        assert.deepEqual(receipts.map(({ toolCallId, toolName, isError }) => [toolCallId, toolName, isError]),
          [["preedit_native_write", "write", false]], "the native invocation already delivered the procedure");
      },
    }], { flags, tools: ["write"], saved: { cwd, configPath: config } });
    assert.equal(readFileSync(preEditWriteTarget, "utf8"), "after native invocation");
  } finally {
    preEditWriteTarget = undefined;
  }

  const [disabled] = await runRpc(["Fix the duplicate registration."], { flags: ["--offline", "--no-skills"], tools: ["write"] });
  assert(!disabled.includes(policy), "disabling native skills must not load the procedure");
  assert(!disabled.includes("<omp-decision-skills>"), "disabling skills must also suppress decision routes");
  await checkSuperstackSkillGate();
  await checkStackTransport();
  await checkSavedStack();
  await checkStackChild();
  await checkDecisionSkills();
  await checkMoonshot();
  await checkStandaloneWorkflows();
}

async function checkMoonshot(): Promise<void> {
  const shipped = readFileSync(join(packageRoot, "skills", "moonshot", "SKILL.md"), "utf8")
    .replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "").trim();
  const prompt = `Reduce latency tenfold on the same workload; find the method and verify the result. ${moonshotReadProbe}`;
  const flags = ["--offline", "--skills", "moonshot"];
  const noMoonshot = (body: unknown) =>
    assert(!textByRole(body, "system", "developer").join("\n").includes("# Automatic Moonshot"));
  await runRpc([stackTurn("/superstack Reduce latency tenfold and verify it.", true, noMoonshot)],
    { flags: ["--offline", "--skills", "superstack"], tools: ["read"] });
  const benchmark = readFileSync(join(packageRoot, "skills/debugging/references/methodology/benchmark-checklist.md"), "utf8").trim();
  await runRpc([{
    type: "prompt", message: `/skill:moonshot Establish a comparable performance baseline. ${moonshotBenchmarkProbe}`,
    requests: 2, inspect: ([initial, result], receipts) => {
      assertStackPolicy(initial, false, "explicit standalone Moonshot benchmark");
      assert.deepEqual(receipts.map(({ toolName, isError }) => [toolName, isError]), [["read", false]]);
      assert(textByRole(result, "tool").join("\n").includes(benchmark));
    },
  }], { flags, tools: ["read"] });
  const cwd = mkdtempSync(join(root, "moonshot-shadow-"));
  const projectMoonshot = join(cwd, ".omp", "skills", "moonshot");
  mkdirSync(projectMoonshot, { recursive: true });
  writeFileSync(join(projectMoonshot, "SKILL.md"), "---\nname: moonshot\ndescription: Project-owned fixture\n---\nPROJECT-MOONSHOT-BODY");
  await runRpc([
    stackTurn("Reduce latency tenfold and verify it.", false, noMoonshot),
    stackTurn("/skill:moonshot Compare this project fixture.", false, body => {
      assert(textByRole(body, "user").some(text => text.includes("PROJECT-MOONSHOT-BODY")));
    }),
  ], { flags: ["--offline"], tools: ["read"], saved: { cwd, configPath: config } });
  for (const stack of [false, true]) {
    await runRpc([{
      type: "prompt", message: stack ? `/superstack ${prompt}` : prompt,
      requests: 2, inspect: ([initial, result], receipts) => {
        assertStackPolicy(initial, stack, "before Moonshot skill read");
        assertStackPolicy(result, stack, "after Moonshot skill read");
        const system = textByRole(initial, "system", "developer").join("\n");
        assert(system.split("# Automatic Moonshot")[1]?.includes(moonshotPath), "automatic routing must point to the standalone ID");
        assert(!textByRole(initial).join("\n").includes(shipped), "the full Moonshot skill must not be preloaded");
        assert.deepEqual(receipts.map(({ toolName, isError }) => [toolName, isError]), [["read", false]]);
        assert(textByRole(result, "tool").some(text => text.includes(shipped)), "both routes must read the shipped standalone procedure");
      },
    }, { type: "goal", op: "get", status: null }], {
      flags: stack ? ["--offline", "--skills", "superstack,moonshot"] : flags, tools: ["read"],
    });
  }
  await runRpc([
    stackTurn("Plan improvements without editing.", false, body => {
      assert(!textByRole(body).join("\n").includes("# Automatic Moonshot"), "the existing flag must disable automatic selection");
    }),
    stackTurn("/skill:moonshot Try the local workload.", false, body => {
      assert(textByRole(body, "user").some(text => text.includes(shipped)), "disabling auto-selection must not disable explicit invocation");
    }),
    { type: "goal", op: "get", status: null },
  ], { flags: [...flags, "--omo-ulw-workflows-disabled"], loadSkills: "without-reader" });
}

async function checkDecisionSkills(): Promise<void> {
  const skills = ["correct", ...decisionPrinciples.filter(name => name !== preEditSkill)];
  const skillBody = (name: string) => readFileSync(join(packageRoot, "skills", name, "SKILL.md"), "utf8")
    .replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "").trim();
  const instructions = (prompt: string) => {
    const blocks = [...prompt.matchAll(/<omp-decision-skills>\n([\s\S]*?)\n<\/omp-decision-skills>/g)];
    assert(blocks.length <= 1, "a turn must not duplicate decision policy");
    if (!blocks.length) return [];
    return [...blocks[0][1].matchAll(/^- skill:\/\/([^\s:]+): /gm)].map(match => match[1]).sort();
  };
  const [ordinary, stacked] = await runRpc([
    stackTurn("기존 순수 계산 함수의 반환식을 단순화해.", false),
    localTurn("/superstack"),
    stackTurn("같은 상태 파일에 쓰는 작업자 두 명의 충돌을 고쳐줘.", true),
  ], { flags: ["--offline", "--skills", skills.join(",")], tools: ["read"] });
  assert.deepEqual(instructions(ordinary), [], "OFF must not advertise gated decision routes");
  assert.deepEqual(instructions(stacked), skills, "ON must advertise the admitted decision routes");
  for (const name of skills) assert(!stacked.includes(skillBody(name)), `do not preload ${name}`);

  await runRpc([
    localTurn("/superstack"),
    "같은 요청이 두 번 전송되는 원인을 조사해.",
    { type: "prompt", message: `같은 가정에 기댄 다른 두 수정이 같은 확인에서 실패했어. 다음 수정 전에 전제를 판별해. ${decisionReadProbe}`,
      requests: 3, inspect: (bodies, receipts) => {
        for (const body of bodies) {
          assert.deepEqual(instructions(textByRole(body, "system", "developer").join("\n")), [attackPremiseSkill]);
        }
        assert.equal(receipts.filter(r => r.toolCallId === decisionReadId && r.toolName === "read" && !r.isError).length, 1);
        assert(textByRole(bodies[1], "tool").some(text => text.includes(skillBody(attackPremiseSkill))),
          "the current standalone skill must resolve through native read on the follow-up");
      } },
  ], { flags: ["--offline", "--skills", attackPremiseSkill], tools: ["read"] });

  const reference = readFileSync(join(packageRoot, "skills", "review-work", "references", "change-risk.md"), "utf8").trim();
  let readOnlyTools: string[] = [];
  await runRpc([
    stackTurn("기존 순수 함수만 점검해.", false, body => { readOnlyTools = offeredTools(body); }),
    {
      type: "prompt", message: `구버전 소비자가 지원되는 저장 형식을 바꾸기 전에 호환성 기준을 확인해. ${blastRadiusReadProbe}`,
      requests: 3, inspect: (bodies, receipts) => {
        for (const body of bodies) {
          const prompt = textByRole(body, "system", "developer").join("\n");
          assert.deepEqual(instructions(prompt), ["review-work/references/change-risk.md"]);
          assert(!prompt.includes(reference), "blast-radius reference must not be preloaded");
          assert.deepEqual(offeredTools(body), readOnlyTools, "the blast-radius decision must not change the tool roster");
        }
        assert.equal(receipts.filter(r => r.toolCallId === decisionReadId && r.toolName === "read" && !r.isError).length, 1);
        assert(textByRole(bodies[1], "tool").some(text => text.includes(reference)),
          "the advertised blast-radius route must resolve to the existing reference");
      },
    },
  ], { flags: ["--offline", "--skills", "review-work"], tools: ["read"] });

  const decisionArgs = "Apply the existing decision procedure to this case.";
  await runRpc([
    localTurn("/superstack"),
    ...decisionPrinciples.map(name => stackTurn(`/skill:${name} ${decisionArgs}`, false, body => {
      const user = textByRole(body, "user").at(-1) ?? "";
      assert(user.includes(skillBody(name)), `explicit ${name} must deliver its procedure without a reader`);
      assert(user.includes(`[Skill directory: ${realpathSync(join(packageRoot, "skills", name))}]`), "relative references must use the canonical skill directory");
      assert(user.includes(`User: ${decisionArgs}`));
      assert(!offeredTools(body).some(tool => ["read", "bash", "eval"].includes(tool)));
    })),
  ], { flags: ["--offline", "--skills", decisionPrinciples.join(",")], loadSkills: "without-reader" });
}

async function checkStandaloneWorkflows(): Promise<void> {
  const tasks = {
    arena: "두 초안을 비교하고 강점을 합쳐줘.",
    "design-code-architecture": "Compare two approaches for this contested state ownership design; don't implement it.",
    "assess-change-impact": "Review this wide diff for safety premises and counterexamples; don't change it.",
    "create-verification-skill": "Author and prove a reusable live verifier for this CLI.",
    "maintain-verification-skill": "Audit the existing live verification skill and drive each mapped feature.",
    "create-formal-verification-skill": "Author a reusable formal check of this retry invariant.",
    "maintain-formal-verification-skill": "Reconcile the formal model after the state transitions changed.",
    recall: "이 저장 형식 작업은 어디까지 했지?",
    "skill-authoring": "Draft a reusable skill without installing it.",
    "trace-forensics": "Diagnose an existing CPU profile without attaching to a running process.",
    refactor: "Simplify the parser without changing which inputs it accepts.",
    "improve-task-prompt": "/super-plan migrate the database",
    unslop: "/super-plan is not just useful, but crucial for our work.",
    "benchmark-checklist": "Verify the measured speedup on the real export path.",
    "principle-migrate-callers-then-delete-legacy-apis": "Cut over the internal API and verify its callers.",
  } as const;
  let ordinaryTools: string[] = [];
  const explicit = Object.entries(tasks).map(([name, task]) =>
    stackTurn(`/skill:${name} ${task}`, false, body => {
      const directory = join(packageRoot, "skills", name);
      const shipped = readFileSync(join(directory, "SKILL.md"), "utf8").replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "").trim();
      const user = textByRole(body, "user").join("\n");
      assert(user.includes(`[Skill directory: ${directory}]`) && user.includes(shipped) && user.includes(task),
        `native invocation must deliver the ${name} body and its argument`);
      assert.deepEqual(offeredTools(body), ordinaryTools, "native skill invocation does not grant tools");
      const delivered = textByRole(body).join("\n");
      assert(!delivered.includes(`<omp-${name}-pointer>`), `native ${name} delivery must not add a second skill pointer`);
      assert(!delivered.includes("<omp-super-plan-pointer>"), "literal prompt arguments may not route another workflow");
      assert(!textByRole(body, "system", "developer").join("\n").includes("<omp-ulw-policy>"));
    }));
  for (const name of ["unslop", "refactor"] as const) {
    const file = join(packageRoot, "skills", name, "SKILL.md");
    const shipped = readFileSync(file, "utf8").replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "").trim();
    await runRpc([
      localTurn("/superstack"),
      stackTurn(`/${name} ${tasks[name]}`, false, body => {
        const delivered = textByRole(body).join("\n");
        assert(delivered.includes(shipped), `/${name} must deliver its own procedure on its first readerless invocation`);
        assert(textByRole(body, "user").some(text => text.includes(tasks[name])));
        assert(!offeredTools(body).includes("read"));
      }),
      localTurn("/superstack off"),
      stackTurn("Explain the previous result, without opening a skill.", false, body => {
        assert(!textByRole(body).join("\n").includes(shipped), `/${name} must not re-deliver its gated procedure after disabling`);
      }),
    ], { flags: ["--offline", "--skills", name], loadSkills: "without-reader" });
  }
  await runRpc([
    stackTurn("두 초안을 비교만 해줘. 현재 상태에서 작업을 재개하지 마.", false, body => {
      ordinaryTools = offeredTools(body);
      assert(!textByRole(body, "user").join("\n").includes("[Skill directory:"),
        "ordinary comparison and pause requests must not be rewritten into skill invocations");
      assert(!/^\s*- (?:improve-task-prompt|refactor|unslop)(?: \(|:)/m.test(textByRole(body, "system", "developer").join("\n")),
        "explicit-only skills must not be advertised in an ordinary turn");
    }),
    localTurn("/superstack"),
    // Check native invocations first, before slash-command pointers enter provider history.
    ...explicit,
    ...(["unslop", "refactor"] as const).map(name =>
      stackTurn(`/${name} ${tasks[name]}`, false, body => {
        const delivered = textByRole(body).join("\n");
        assert.equal(delivered.split(`<omp-${name}-pointer>`).length - 1, 1, "the slash command must point to the skill once");
        assert(delivered.includes(join(packageRoot, "skills", name, "SKILL.md")));
        assert(textByRole(body, "user").some(text => text.includes(tasks[name])), "the slash command preserves the task");
        assert(!delivered.includes("<omp-super-plan-pointer>") && !delivered.includes("<omp-ulw-policy>"));
        assert.deepEqual(offeredTools(body), ordinaryTools, "the slash command does not grant tools");
      })),
    stackTurn("Continue with an unrelated explanation.", true, body => {
      assert(!textByRole(body, "system", "developer").join("\n").includes("<omp-ulw-policy>"), "a rewrite must not arm later turns");
    }),
  ], { flags: ["--offline", "--skills", Object.keys(tasks).join(",")], loadSkills: "without-reader" });
}

async function checkModelGoalInterruptions(): Promise<void> {
  const objective = "Decrypt the isolated fixture and verify its checksum";
  const beforeGoal = "SUPER-GOAL-TREE-BEFORE-CREATE";
  let beforeGoalLeaf = "";
  let sessionId: string | undefined;
  const sameSession = (state: unknown) => {
    assert(typeof state === "object" && state !== null && "sessionId" in state && typeof state.sessionId === "string");
    if (sessionId === undefined) sessionId = state.sessionId;
    else assert.equal(state.sessionId, sessionId, "tree navigation must stay inside the original session");
  };
  let goalId: string | undefined;
  const sameGoal = (goal: unknown) => {
    assert(typeof goal === "object" && goal !== null && "id" in goal && typeof goal.id === "string" &&
      "objective" in goal && goal.objective === objective, "RPC must read back the test goal");
    if (goalId === undefined) goalId = goal.id;
    else assert.equal(goal.id, goalId, "model and operator actions must preserve goal identity");
  };
  const attempt = (fixture: GoalScenario): ControlProbe => ({
    type: "prompt",
    message: "command" in fixture ? `${fixture.command} ${fixture.userText}` : fixture.userText,
    requests: null,
    inspect: (bodies, receipts) => {
      const isReview = (body: unknown) => goalReviewScenario(body) === fixture;
      const expectedReviews = fixture === goalScenarios.nativeStop ? 2 : 1;
      assert.equal(bodies.filter(isReview).length, expectedReviews,
        `expected ${expectedReviews} tool-free assessment(s) with current-turn history for ${fixture.userText}`);
      const turns = bodies.filter(body => !isReview(body));
      assert(turns.length && turns.every(body => goalScenarioFor(textByRole(body, "user").at(-1)) === fixture),
        `unexpected request outside the main turn and its assessment for ${fixture.userText}`);
      const [main] = turns;
      const tools = offeredTools(main);
      for (const { name } of fixture.calls) {
        assert(tools.includes(name), `the main turn must be offered the native ${name} tool`);
      }
      if (fixture === goalScenarios.branchAsk) {
        const history = textByRole(main, "user");
        const hasPrompt = (text: string) => history.some(user => user.includes(text));
        assert(hasPrompt(beforeGoal) && !hasPrompt(goalScenarios.sameEvidence.userText),
          `wrong branch for ask: before-create=${hasPrompt(beforeGoal)}, earlier-attempt=${hasPrompt(goalScenarios.sameEvidence.userText)}, user messages=${JSON.stringify(history.map(text => text.slice(-180)))}`);
      }
      assert.deepEqual(receipts.map(receipt => [receipt.toolCallId, receipt.toolName, receipt.isError]),
        fixture.calls.map(call => [call.id, call.name, call.refused]), JSON.stringify(receipts));
      // The judge must see the stop when reviewing the ask, but that review
      // must not itself authorize the subsequent pause.
      if (fixture === goalScenarios.nativeStop) {
        const ask = fixture.calls[0];
        const firstResult = bodies.findIndex(body => !isReview(body) && hasProviderToolResult(body, ask.id));
        assert(firstResult > 0, "the model must receive the irrelevant ask's refusal");
        assert.equal(bodies.slice(0, firstResult).filter(isReview).length, 1,
          "the judge must assess evidence of the whole-goal stop when reviewing the ask");
      }
      for (const { id, refused } of fixture.calls) {
        if (refused) assert(hasProviderToolResult(turns.at(-1), id), `the main turn must receive the native refusal for ${id}`);
      }
    },
  });
  const { sameEvidence, branchAsk, nativeStop, blocker } = goalScenarios;
  const messageOffset = messageTypes.length;
  // Bypass the general tool approval gate so only the goal policy can refuse.
  await runRpc([
    beforeGoal,
    { type: "rpc", command: () => ({ type: "get_state" }), inspect: sameSession },
    { type: "rpc", command: () => ({ type: "get_entries" }), inspect: data => { beforeGoalLeaf = sessionLeaf(data); } },
    { type: "goal", op: "create", objective, status: "active", inspect: sameGoal },
    attempt(sameEvidence),
    { type: "goal", op: "get", status: "active", inspect: sameGoal },
    { type: "rpc", command: () => ({ type: "navigate_tree", entryId: beforeGoalLeaf }) },
    { type: "rpc", command: () => ({ type: "get_entries" }), inspect: data => {
      assert.equal(sessionLeaf(data), beforeGoalLeaf, "navigate to the leaf before the native goal record");
    } },
    { type: "rpc", command: () => ({ type: "get_state" }), inspect: sameSession },
    { type: "goal", op: "get", status: "active", inspect: sameGoal },
    attempt(branchAsk),
    { type: "goal", op: "get", status: "active", inspect: sameGoal },
    attempt(nativeStop),
    { type: "goal", op: "get", status: "paused", inspect: sameGoal },
    { type: "goal", op: "resume", status: "active", inspect: sameGoal },
    attempt(blocker),
    { type: "goal", op: "get", status: "paused", inspect: sameGoal },
    { type: "goal", op: "resume", status: "active", inspect: sameGoal },
    { type: "goal", op: "pause", status: "paused", inspect: sameGoal },
    { type: "goal", op: "resume", status: "active", inspect: sameGoal },
  ], { flags: ["--offline", "--skills", "superstack", "--approval-mode", "yolo"], tools: ["goal", "ask"], forbidDialogs: true });
  assert.equal(messageTypes.slice(messageOffset).filter(type => type === "skill-prompt").length, 1,
    "the whole-goal stop must be delivered through OMP's native skill dispatch");
}

async function checkExistingSuper(): Promise<void> {
  const rejectionOffset = requests.length;
  const rejected = Bun.spawn([
    "omp", "--mode", "json", "--no-tools", "--no-extensions", "-e", packageRoot, "-e", providerExtension,
    "--model", "omo-super-probe/gpt-6.1-sol", "--cwd", root, "--no-session", "Must not start a model turn",
  ], { cwd: root, env: hostEnv, stdin: "ignore", stdout: "ignore", stderr: "pipe", timeout: 10000 });
  const [rejectedExit, rejectedError] = await Promise.all([rejected.exited, new Response(rejected.stderr).text()]);
  assert.equal(rejectedExit, 2, rejectedError);
  assert.match(rejectedError, /--no-tools cannot be combined with --extension, -e/);
  assert.equal(requests.length, rejectionOffset, "the CLI must reject explicit extensions before a model turn");

  const directive = readFileSync(new URL("../skills/super/SKILL.md", import.meta.url), "utf8").split("<ultrawork-mode>")[1].split("</ultrawork-mode>")[0];
  for (const model of ["gpt-6-astra", "gpt-6-astra-fast", "gpt-6.1-sol", "gpt-6-sol", "gpt-6-luna-fast", "claude-haiku-5.5", "gemini-4-argon"]) {
    const [prompt] = await run(["/super validate the shared directive"], [], undefined, undefined, model);
    assert(prompt.includes(`<ultrawork-mode>${directive}</ultrawork-mode>`));
  }
  for (const model of ["claude-haiku-5.5", "claude-fable-5.2", "gpt-6.1-terra", "gpt-6.2-astra", "gpt-6.2-sol", "swe-2-1"]) {
    const [prompt] = await run(["verify the selected model profile"], [], undefined, undefined, model);
    const request = requests.at(-1);
    const profile = renderPreset({ provider: "omo-super-probe", id: model, name: model }, { surface: "app", toolNames: offeredTools(request) });
    assert(profile);
    if (model === "swe-2-1") assert.equal(profile.name, "kimi-k3");
    assert(prompt.includes(`<omp-model-preset>\n${profile.prompt}\n</omp-model-preset>`), `actual provider request must contain the shipped ${model} profile`);
    assert(typeof request === "object" && request !== null && "model" in request);
    assert.equal(request.model, model, "prompt routing must not change the requested model");
  }
  const workflows = [
    ["super-plan", "ultrathink-notice"], ["super-loop", "orchestrate-notice"],
    ["super-run", "orchestrate-notice"], ["super-research", "workflow-notice"], ["super-graph", "workflow-notice"],
  ] as const;
  const superSkills = ["super", ...workflows.map(([name]) => name)];
  await runRpc([
    localTurn("/superstack"),
    { type: "rpc", command: () => ({ type: "get_available_commands" }), inspect: data => {
      assert(typeof data === "object" && data !== null && "commands" in data && Array.isArray(data.commands));
      const commands: unknown[] = data.commands;
      const sources = new Map<string, unknown>();
      const names = new Set<string>();
      for (const entry of commands) {
        assert(typeof entry === "object" && entry !== null && "name" in entry && typeof entry.name === "string" && "source" in entry);
        sources.set(entry.name, entry.source);
        names.add(entry.name);
        if ("aliases" in entry && Array.isArray(entry.aliases)) {
          for (const alias of entry.aliases) if (typeof alias === "string") names.add(alias);
        }
      }
      for (const name of superSkills) {
        assert.equal(sources.get(name), "extension", `discoverable SUPER command: /${name}`);
      }
      for (const entry of readdirSync(join(packageRoot, "skills"), { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        assert.equal(sources.get(`skill:${entry.name}`), "skill", `discoverable native skill: /skill:${entry.name}`);
      }
      assert.equal(sources.get("computer"), "builtin", "OMP's native /computer command must remain available");
      assert.equal(sources.get("init"), "file", "OMP's stock /init prompt must remain available");
      for (const name of ["ulw", "ultrawork", "ulw-plan", "ulw-loop", "ulw-execute", "ulw-research", "mass-ulw", "hyperplan", "memory-advisor", "ultimate-browsing", "computer-use", "coding-agent-sessions", "ast-grep", "lsp-setup", "init-deep", "poteto-mode", "poteto-help", "setup-pstack"]) {
        assert(!names.has(name), `retired command must not be discoverable: /${name}`);
        assert(!names.has(`skill:${name}`), `retired skill must not be discoverable: /skill:${name}`);
      }
    } },
    "inspect installed skill metadata",
  ], { loadSkills: true });
  for (const name of ["browser", "debugging", "review-work", "eval-integrity", "visual-qa", "visualize", "frontend", "data-scientist", "unslop", "reflection", "refactor"]) {
    const command = name === "browser" ? "web-browser" : name;
    const invocation = `/${command} exercise installed routing`;
    const [prompt] = stackSkillNames.includes(name)
      ? await runRpc([localTurn("/superstack"), invocation], { flags: ["--offline", "--skills", name], loadSkills: "without-reader" })
      : await run([invocation]);
    const body = JSON.stringify(requests.at(-1));
    assert(body.includes(`<omp-${name}-pointer>`), `real command must resolve its skill pointer: ${name}`);
    assert(body.includes(join(packageRoot, "skills", name, "SKILL.md")));
    assert(!prompt.includes("<omp-ulw-policy>"));
  }
  {
    const name = "review-work";
    for (const args of ["", "super verify this local probe", "super-plan plan this local probe"]) {
      const offset = requests.length;
      const messageOffset = messageTypes.length;
      const prompts = await runRpc([`/skill:${name}${args ? ` ${args}` : ""}`, "continue"],
        { flags: ["--skills", name], loadSkills: "without-reader" });
      assert.equal(prompts.length, 2);
      assert.equal(messageTypes.slice(messageOffset).filter(type => type === "skill-prompt").length, 1,
        `${name} must use native skill dispatch`);
      for (const prompt of prompts) assert.equal(prompt.includes("<omp-ulw-policy>"), args !== "", `native skill body must not activate SUPER: ${name}`);
      assert.equal(JSON.stringify(requests[offset]).includes("<omp-super-plan-pointer>"), args.startsWith("super-plan"), `only explicit arguments select planning: ${name}`);
      assert(!JSON.stringify(requests[offset]).includes(`<omp-${name}-pointer>`), "already-expanded native skill must not receive a duplicate pointer");
    }
  }

  const nativeArgs = "Explain the local example.";
  await runRpc([nativeArgs], { flags: ["--skills", "super"], loadSkills: "without-reader" });
  // OMP may add native schemas to an empty allowlist. Compare to the real
  // baseline; no reader or bridge should be needed for native skill expansion.
  const baseline = offeredTools(requests.at(-1));
  assert(!baseline.some(name => ["read", "bash", "eval"].includes(name)));
  for (const skill of superSkills) {
    const offset = requests.length;
    const customOffset = messageTypes.length;
    const prompts = await runRpc([`/skill:${skill} ${nativeArgs}`, "Continue explaining.", { type: "goal", op: "get", status: null }],
      { flags: ["--skills", skill], loadSkills: "without-reader" });
    assert.equal(messageTypes.slice(customOffset).filter(type => type === "skill-prompt").length, 1,
      `${skill} must use native skill dispatch exactly once`);
    const request = requests[offset];
    assert.deepEqual(offeredTools(request), baseline, `native skill must not grant tools: ${skill}`);
    const directory = join(packageRoot, "skills", skill);
    const body = readFileSync(join(directory, "SKILL.md"), "utf8").replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "").trim();
    const user = textByRole(request, "user").join("\n");
    const header = `[IMPORTANT: User invoked the "${skill}" skill; follow its instructions. Full skill below.]`;
    const directoryMarker = `[Skill directory: ${directory}]`;
    const start = user.indexOf(header);
    const end = user.indexOf(directoryMarker);
    assert(start >= 0 && end > start, `${skill} must deliver the native skill envelope`);
    // OMP normalizes blank lines and table-cell padding in native skill messages.
    const lines = (text: string) => text.split(/\r?\n/).map(line => line.trimEnd())
      .map(line => line.startsWith("|") ? line.replace(/[ \t]*\|[ \t]*/g, "|") : line).filter(Boolean);
    const delivered = user.slice(start + header.length, end).trimEnd().replace(/\n---$/, "");
    assert.deepEqual(lines(delivered), lines(body), `${skill} body must arrive in the user message without a reader`);
    assert.equal(user.split(directoryMarker).length - 1, 1, `${skill} must resolve its shipped directory once`);
    assert(user.includes(`User: ${nativeArgs}`), `${skill} must preserve its original arguments`);
    assert(!textByRole(request).join("\n").includes(`<omp-${skill}-pointer>`), `native skill must not receive a duplicate pointer: ${skill}`);
    assert(prompts.every(prompt => !prompt.includes("<omp-ulw-policy>")), `${skill} must not arm SUPER by itself`);
  }

  const armed = await run(["/super verify this local probe", "continue"]);
  assert.equal(armed.length, 2);
  for (const prompt of armed) {
    assert(prompt.includes(`<ultrawork-mode>${directive}</ultrawork-mode>`), "actual provider request must contain the shared shipped directive");
    assert.equal(prompt.split("<omp-ulw-policy>").length - 1, 1, "policy must not duplicate on follow-up");
    assert.equal(prompt.split("<omp-model-preset>").length - 1, 1, "model preset must coexist with SUPER");
  }
  for (const text of [
    "Explain the quoted token `super`.", "Explain super", "Explain /super", "What does /super-plan do?", "Explain super-plan",
    "Please use super-loop for this task", "Please use /super-loop for this task",
    "Do not use tmux, but super verify this local probe", "Read doc/super/notes.md", "Do not use super; fix this normally",
    "> super-plan the old task", "[REPORT] worker mentioned super-loop", "see https://example.com/search?q=super",
  ]) {
    const [prompt] = await run([text]);
    assert(!prompt.includes("<omp-ulw-policy>"), `reference must not arm: ${text}`);
    assert(!JSON.stringify(requests.at(-1)).includes("-pointer>"), `reference must not inject a skill pointer: ${text}`);
  }
  const [graph] = await run(['/super-graph plan the migration of `<skill name="super-graph">`']);
  assert(!graph.includes("<omp-ulw-policy>"), "graph must not arm SUPER");
  assert(JSON.stringify(requests.at(-1)).includes("<omp-super-graph-pointer>"), "a quoted tag must not suppress a real graph invocation");
  const [contrast] = await run(["/super Do not use tmux, but verify this local probe"]);
  assert(contrast.includes("<omp-ulw-policy>"));
  const disabled = await run(["super verify this probe"], ["--omo-ultrawork-disabled"]);
  assert.equal(disabled.length, 1);
  assert(!disabled[0].includes("<omp-ulw-policy>"));
  for (const [command, notice] of workflows) {
    const noticeOffset = messageTypes.length;
    const specialised = await runRpc([`/${command} exercise this local probe`], { model: "gemini-4-argon", tools: ["task", "eval"] });
    assert.equal(specialised.length, 1);
    assert.equal(specialised[0].includes("<omp-ulw-policy>"), command !== "super-graph");
    const request = JSON.stringify(requests.at(-1));
    assert(request.includes(`<omp-${command}-pointer>`), `${command} must use its canonical workflow marker`);
    assert(request.includes(join(packageRoot, "skills", command, "SKILL.md")), `${command} must route to the canonical workflow`);
    assert.deepEqual(messageTypes.slice(noticeOffset).filter(type => nativeNotices.includes(type)), [notice], `${command} must activate its native execution mode exactly once`);
  }
  for (const [input, expected] of [
    ["super-plan exercise bare command", ["ultrathink-notice"]],
    ["super-run workflowz exercise override", ["workflow-notice"]],
    ["Explain `/super-plan`", []],
    ["super-research exercise bare command", ["workflow-notice"]],
    ["super-graph exercise bare command", ["workflow-notice"]],
    ["/super-run workflowz exercise override", ["workflow-notice"]],
    ["/super-run use workflowz.", ["workflow-notice"]],
    ["/super-run read workflowz.ts", ["orchestrate-notice"]],
    ["/super-plan jevify exercise override", ["jevify-notice"]],
    ["/super-research workflowz exercise explicit default", ["workflow-notice"]],
    ["/super-plan", ["ultrathink-notice"]],
    ["Explain `super-plan`", []],
  ] as const) {
    const noticeOffset = messageTypes.length;
    await run([input], [], undefined, undefined, "gpt-6-astra", false, ["task", "eval"]);
    assert.deepEqual(messageTypes.slice(noticeOffset).filter(type => nativeNotices.includes(type)), [...expected], input);
  }
  for (const streamingBehavior of ["steer", "followUp"] as const) {
    const noticeOffset = messageTypes.length;
    await run(["super-loop exercise RPC prompt delivery"], [], undefined, undefined, "gpt-6-astra", false, ["task", "eval"], streamingBehavior);
    assert.deepEqual(messageTypes.slice(noticeOffset).filter(type => nativeNotices.includes(type)), ["orchestrate-notice"]);
  }
  const disabledConfigRoot = mkdtempSync(join(tmpdir(), "omo-native-keywords-"));
  try {
    const configPath = join(disabledConfigRoot, "config.yml");
    for (const config of ["magicKeywords:\n  enabled: false\n", "magicKeywords:\n  workflow: false\n"]) {
      writeFileSync(configPath, config);
      const noticeOffset = messageTypes.length;
      await run(["/super-research exercise disabled native setting"], ["--config", configPath], undefined, undefined, "gpt-6-astra", false, ["task", "eval"]);
      assert.deepEqual(messageTypes.slice(noticeOffset).filter(type => nativeNotices.includes(type)), []);
    }
  } finally { rmSync(disabledConfigRoot, { recursive: true, force: true }); }
  for (const [flags, tools] of [[["--omo-ulw-workflows-disabled"], ["task", "eval"]], [[], ["read"]]]) {
    const noticeOffset = messageTypes.length;
    await run(["/super-research exercise unavailable native workflow"], flags, undefined, undefined, "gpt-6-astra", false, tools);
    assert.deepEqual(messageTypes.slice(noticeOffset).filter(type => nativeNotices.includes(type)), []);
  }
  const plainOffset = messageTypes.length;
  await run(["/super exercise native ownership"], [], undefined, undefined, "gpt-6-astra", false, ["task", "eval"]);
  assert.deepEqual(messageTypes.slice(plainOffset).filter(type => nativeNotices.includes(type)), [], "plain SUPER must not implicitly select a specialised native mode");
  const explicitOffset = messageTypes.length;
  const [combined] = await run(["/super ultrathink orchestrate workflowz jevify exercise native ownership"], [], undefined, undefined, "gpt-6-astra", false, ["task", "eval"]);
  assert.deepEqual(messageTypes.slice(explicitOffset).filter(type => nativeNotices.includes(type)).sort(), nativeNotices.toSorted(), "explicit native modes must retain their own notices exactly once");
  assert.equal(combined.split("<omp-ulw-policy>").length - 1, 1);
  for (const mode of ["loop", "run"] as const) {
    const continued = await run([`/super-${mode} exercise owned local state`], [], mode);
    assert.equal(continued.length, mode === "run" ? 3 : 2, `${mode} must continue through its final gate and stop at completed state`);
  }
  const research = await run(["/super-research exercise session-owned research goals"], [], "loop");
  assert.equal(research.length, 2, "standalone research must resume through its shared goal ledger and stop at completed state");
  const blocked = await run(["/super-run exercise blocked-only state"], [], "run-blocked");
  assert.equal(blocked.length, 1, "blocked-only plans must not automatically reopen");
  const mixed = await run(["/super-run exercise independent work and final verification"], [], "run-mixed");
  assert.equal(mixed.length, 3, "mixed plans must finish pending work and verification without reopening blocked rows");
  const nativePlan = await run(["/super-run local://approved-plan.md"], [], "run-native");
  assert.equal(nativePlan.length, 3, "native plans must continue through approved task progress and settle after completion");
  const offset = requests.length;
  const [held] = await run([
    { type: "prompt", message: "/stop-continuation", requests: 0, local: true, notice: "continuation stopped for this session" },
    { type: "prompt", message: "Ordinary follow-up while held", requests: 1 },
    { type: "prompt", message: "/resume-continuation", requests: 2, notice: "Requested resumption" },
  ], [], "loop");
  assert(held.includes("<omp-ulw-continuation-paused>"));
  assert(!JSON.stringify(requests[offset]).includes("Resume the owning workflow from"));
  assert(JSON.stringify(requests[offset + 1]).includes("Resume the owning workflow from"));
  const rpcGoal = await run([
    { type: "goal", op: "create", objective: "Independent RPC-native goal", status: "active" },
    { type: "prompt", message: "/stop-continuation", requests: 0, local: true, notice: "op=pause" },
    { type: "goal", op: "get", status: "active" },
    { type: "goal", op: "pause", status: "paused" },
    { type: "prompt", message: "/resume-continuation", requests: 0, local: true, notice: "op=resume" },
    { type: "goal", op: "get", status: "paused" },
  ], ["--no-skills"], undefined, undefined, "gpt-6.1-sol", false, ["goal"]);
  assert.equal(rpcGoal.length, 0);
  for (const provider of ["deepseek", "omo-third-party-probe"]) {
    const [prompt] = await run(["verify the selected model profile"], [], undefined, provider);
    const profile = renderPreset({ provider, id: "deepseek-v4-flash-omo-local-probe", name: "DeepSeek V4 Flash" }, { surface: "app", toolNames: offeredTools(requests.at(-1)) });
    assert(profile);
    assert(prompt.includes(`<omp-model-preset>\n${profile.prompt}\n</omp-model-preset>`), "actual provider request must contain the provider-specific shipped profile");
  }
  const definition = (request: unknown, name: string) => {
    assert(typeof request === "object" && request !== null && "tools" in request && Array.isArray(request.tools));
    const tool: unknown = request.tools.find((entry: unknown) =>
      typeof entry === "object" && entry !== null && "function" in entry && typeof entry.function === "object"
      && entry.function !== null && "name" in entry.function && entry.function.name === name,
    );
    assert(typeof tool === "object" && tool !== null && "function" in tool && typeof tool.function === "object" && tool.function !== null,
      `provider request must expose ${name} directly`);
    const spec = tool.function;
    assert("description" in spec && typeof spec.description === "string", `${name} must have a native description`);
    return { description: spec.description, parameters: "parameters" in spec ? spec.parameters : undefined };
  };
  // Without eval, drive the native todo directly instead of pinning help text.
  const todoOffset = requests.length;
  const [toolPrompt] = await runRpc([{
    type: "prompt", message: `Verify the direct task and todo contracts. ${todoProbe}`,
    requests: todoCalls.length + 1, inspect: (_bodies, receipts) => {
      assert.deepEqual(receipts.map(({ toolName, toolCallId, isError }) => [toolName, toolCallId, isError]),
        todoCalls.map(({ name, id }) => [name, id, false]));
      const view = receipts.find(receipt => receipt.toolCallId === todoViewId)?.result;
      assert(typeof view === "object" && view !== null && "details" in view);
      const details = view.details;
      assert(typeof details === "object" && details !== null && "phases" in details && Array.isArray(details.phases));
      const items = details.phases.flatMap((phase: unknown) => {
        assert(typeof phase === "object" && phase !== null && "tasks" in phase && Array.isArray(phase.tasks));
        return phase.tasks;
      });
      assert.deepEqual(items, [
        { content: todoTarget, status: "completed" },
        { content: todoUnrelated, status: "in_progress" },
      ], "native todo must complete exactly the requested entry");
    },
  }], { tools: ["task", "wait", "todo", "bash"] });
  const directRequest = requests[todoOffset];
  assert(toolPrompt.includes("Never make a todo-only turn: emit todo in the same response as the next real tool call."));
  const { description: taskDescription, parameters: taskParameters } = definition(directRequest, "task");
  assert(taskDescription.includes("Supply authoritative inputs, numbered must-do steps, allowed write scope, forbidden deviations and concrete success criteria."));
  assert(taskDescription.includes("Supply the diff, affected contracts and existing QA evidence."));
  assert(taskDescription.includes("Supply the scope and trust boundaries."));
  assert(typeof taskParameters === "object" && taskParameters !== null && "properties" in taskParameters && typeof taskParameters.properties === "object" && taskParameters.properties !== null);
  assert("context" in taskParameters.properties && "tasks" in taskParameters.properties);
  assert("required" in taskParameters && Array.isArray(taskParameters.required) && taskParameters.required.includes("context") && taskParameters.required.includes("tasks"));
  const taskArray = taskParameters.properties.tasks;
  assert(typeof taskArray === "object" && taskArray !== null && "items" in taskArray);
  const taskItems = taskArray.items;
  assert(typeof taskItems === "object" && taskItems !== null && "properties" in taskItems && typeof taskItems.properties === "object" && taskItems.properties !== null);
  assert("task" in taskItems.properties && "solutionSpace" in taskItems.properties);
  for (const forbidden of ["category", "subagent_type", "prompt", "load_skills", "run_in_background"]) {
    assert(!(forbidden in taskParameters.properties), `native task schema must not expose legacy field: ${forbidden}`);
  }
  const [evalPrompt] = await run(["inspect the native eval shell-helper contract"], [], undefined, undefined, "gpt-6.1-sol", false, ["task", "wait", "todo", "eval", "bash"]);
  const { description: evalDescription } = definition(requests.at(-1), "eval");
  assert(!evalPrompt.includes("Use `sh()`"), "model presets must leave shell-helper contracts to native eval documentation");
  const shSignature = evalDescription.split("\n").find(line => line.includes("sh(command,") && line.includes("embedded bash engine"));
  assert(shSignature?.includes("runs to completion (never backgrounded)"), "native eval must retain the shell helper's completion contract");
  assert(evalDescription.includes("stdout+stderr") && evalDescription.includes("ShellError"));
}

try {
  if (process.argv.includes("--goal-only")) {
    await checkModelGoalInterruptions();
  } else {
    if (!process.argv.includes("--superstack-only")) {
      await checkModelGoalInterruptions();
      await checkExistingSuper();
    }
    await checkSuperstack();
  }
} finally {
  await server.stop(true);
  rmSync(root, { recursive: true, force: true });
}
console.log(JSON.stringify({ status: "PASS", requests: requests.length, ...(stackPolicyBytes ? { stackPolicyBytes } : {}) }));
