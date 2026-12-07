import type { SuperApi, SuperContext, SuperStopEvent } from "./super";
import { messageText } from "./native-skill";
import { goalOwnerType } from "./super-control";

type Message = Readonly<Record<string, unknown>>;

const recovery = `The native goal is still active. The last automatic turn returned without new tool activity.
Use the current goal and latest user instructions to choose and execute the next authorized unfinished step now. A partial-result recap is not a next step. Skip a blocked item only when the user's scope and actual dependencies allow it. Do not repeat the same reads or checks just to keep the loop alive. If all remaining authorized work is blocked, explain the concrete external prerequisite; do not claim completion.`;
const asyncRecoveryType = "omo-ultrawork:goal-async-recovery";
const asyncRecovery = `The active SUPER goal yielded with open TODOs while background work is still running. This is a one-time recovery turn, not a job result or new user authorization.
Do the next authorized unfinished step now only if it can proceed independently of the running work. Respect the user's scope and TODO order. Use existing evidence; never rerun, cancel, or collect an unfinished job early. If only pending work remains, yield to OMP's normal result delivery rather than reporting partial work as finished.`;

const record = (value: unknown): Message | undefined =>
  typeof value === "object" && value !== null ? value as Message : undefined;

function hasOpenTodos(ctx: SuperContext, goalId: string): boolean {
  const branch = ctx.sessionManager.getBranch();
  // The branch must belong to this goal, but entering it does not reset OMP's
  // current checklist. Its latest snapshot can predate the owner record.
  if (!branch.some(entry => entry.type === "custom" && entry.customType === goalOwnerType &&
    record(entry.data)?.goalId === goalId)) return false;
  for (let i = branch.length - 1; i >= 0; i--) {
    const entry = branch[i];
    // OMP journals direct TODO commits in tool results and outside-tool edits
    // (including Eval bridge commits) as user_todo_edit.
    let phases: unknown;
    if (entry.type === "custom" && entry.customType === "user_todo_edit") phases = record(entry.data)?.phases;
    const message = record(entry.message);
    if (entry.type === "message" && message?.role === "toolResult" && message.toolName === "todo" && !message.isError) {
      const details = record(message.details);
      if (details?.op !== "view") phases = details?.phases;
    }
    if (Array.isArray(phases)) return phases.some(phase => {
      const tasks = record(phase)?.tasks;
      return Array.isArray(tasks) && tasks.some(task => {
        const status = record(task)?.status;
        return status === "pending" || status === "in_progress" || status === "blocked";
      });
    });
  }
  return false;
}

type RecoveryHost = {
  enabled(ctx: SuperContext): boolean;
  submitsInput(data: string): boolean;
};

async function loadRecoveryHost(): Promise<RecoveryHost> {
  const [{ lookup }, { findScopedSettings }, { decodeInput }] = await Promise.all([
    import("@oh-my-pi/pi-coding-agent/config/registry"),
    import("@oh-my-pi/pi-coding-agent/config/settings"),
    import("@oh-my-pi/pi-tui/driver/input/decoder"),
  ]);
  const continuationModes = lookup("goal.continuationModes");
  return {
    enabled(ctx) {
      const scope = findScopedSettings(ctx.cwd);
      const modes = scope && continuationModes?.get(scope);
      return Array.isArray(modes) && modes.includes("interactive");
    },
    submitsInput: data => decodeInput(data, { kitty: true }).some(event => event.type === "key" &&
      event.key.kind !== "release" && (event.key.id === "enter" || event.key.id === "alt+enter")),
  };
}

type WakeAttempt = { sessionId: string; goalId: string; attempt: string; input: number };
type Loop = {
  input: number;
  final?: unknown;
  wait: boolean;
  recovery?: string;
};

function asyncRecoveryDetails(message: Message): Message | undefined {
  if (message.role === "custom" && message.customType === asyncRecoveryType &&
    message.display === false && message.attribution === "agent") return record(message.details);
}

function continuationKind(message: Message): "native" | "recovery" | undefined {
  if (message.role !== "custom" || message.attribution !== "agent" || message.display !== false) return;
  if (message.customType === "goal-continuation") return "native";
  if (message.customType === "session-stop-continuation" && message.content === recovery) return "recovery";
}

function toolActivity(messages: readonly Message[]): readonly unknown[] {
  const activity: unknown[] = [];
  for (const message of messages) {
    if (message.role === "assistant" && Array.isArray(message.content)) {
      const content: readonly unknown[] = message.content;
      for (const block of content) {
        if (typeof block === "object" && block !== null && "type" in block && block.type === "toolCall" &&
          "name" in block && "arguments" in block) activity.push(["call", block.name, block.arguments]);
      }
    } else if (message.role === "toolResult") {
      activity.push(["result", message.toolName, message.content, message.isError === true]);
    }
  }
  return activity;
}

export function registerGoalContinuation(pi: SuperApi, activeOwnedGoal: (ctx: SuperContext) => string | undefined,
  loadHost: () => RecoveryHost | Promise<RecoveryHost> = loadRecoveryHost) {
  let submitted: { readonly session: string; readonly timestamp: number; readonly kind: "native" | "recovery" } | undefined;
  let previous: { readonly session: string; readonly objective: string; readonly activity: readonly unknown[] } | undefined;
  let asyncSent: WakeAttempt | undefined;
  let host: RecoveryHost | undefined;
  let removeInputObserver: (() => void) | undefined;
  let operatorInput = 0;
  let stopForGoal: string | undefined;
  let loop: Loop | undefined;
  const clear = () => { submitted = undefined; previous = undefined; };
  const resetLoop = () => { clear(); loop = undefined; operatorInput++; };
  const observeSubmit = (text: string, ctx: SuperContext) => {
    operatorInput++;
    if (/^\/(?:stop-continuation|goal\s+(?:pause|drop))\s*$/i.test(text.trim())) stopForGoal = activeOwnedGoal(ctx) ?? stopForGoal;
    if (/^\/(?:resume-continuation|goal\s+resume)\s*$/i.test(text.trim())) stopForGoal = undefined;
  };
  pi.on("session_start", async (_event, ctx) => {
    resetLoop();
    removeInputObserver?.();
    removeInputObserver = undefined;
    host = undefined;
    stopForGoal = undefined;
    if (ctx.mode !== "tui" || ctx.agent.kind !== "main" || !ctx.ui.onTerminalInput) return;
    host = await loadHost();
    removeInputObserver = ctx.ui.onTerminalInput(data => {
      if (host?.submitsInput(data)) observeSubmit(ctx.ui.getEditorText?.() ?? "", ctx);
      return undefined;
    });
  });
  for (const event of ["session_switch", "session_branch", "session_tree"] as const) pi.on(event, resetLoop);
  pi.on("input", (event, ctx) => {
    if (event.source === "interactive" && ctx.agent.kind === "main") observeSubmit(event.text, ctx);
  });
  pi.on("agent_start", () => {
    submitted = undefined;
    loop = { input: operatorInput, wait: false };
  });
  pi.on("message_start", ({ message }, ctx) => {
    if (ctx.agent.kind !== "main") return;
    const attempt = asyncRecoveryDetails(message)?.attempt;
    if (loop && typeof attempt === "string") loop.recovery = attempt;
    if (message.role === "user" && message.synthetic !== true && message.attribution !== "agent") {
      clear();
    } else {
      const kind = continuationKind(message);
      if (kind && typeof message.timestamp === "number") {
        submitted = { session: ctx.sessionManager.getSessionId(), timestamp: message.timestamp, kind };
      }
    }
  });
  pi.on("message_end", ({ message }, ctx) => {
    if (!loop || ctx.agent.kind !== "main") return;
    if (message.role === "assistant") loop.final = message.timestamp;
    if (message.role === "toolResult") {
      // An open ask has not settled the loop; a rejected ask/wait is not a
      // request to start waiting. Never inspect tool results from old loops.
      loop.wait = message.isError !== true && (message.toolName === "wait" || message.toolName === "yield");
    }
  });
  pi.on("goal_updated", ({ goal }) => { if (goal?.status !== "active") clear(); });
  const eligibleGoal = (ctx: SuperContext) => {
    if (ctx.mode !== "tui" || ctx.agent.kind !== "main" || !host?.enabled(ctx)) return;
    const modes = ctx.sessionModes?.getState();
    if (modes?.plan?.status !== "inactive" || modes.loop?.status !== "inactive") return;
    const goal = activeOwnedGoal(ctx);
    if (goal && goal !== stopForGoal) return goal;
  };
  const canAdmit = (wake: WakeAttempt, ctx: SuperContext) =>
    wake.sessionId === ctx.sessionManager.getSessionId() && wake.input === operatorInput && eligibleGoal(ctx) === wake.goalId;
  pi.on("context", ({ messages }, ctx) => {
    if (ctx.agent.kind !== "main") return;
    const wake = asyncSent;
    const index = wake ? messages.findLastIndex(message => asyncRecoveryDetails(message)?.attempt === wake.attempt) : -1;
    const beforeReply = messages.findLastIndex(message => message.role === "assistant");
    // OMP prepares the provider context before emitting message_start for
    // its inputs. The current attempt is still in the suffix of unclaimed input.
    const fresh = index > beforeReply;
    const keep = wake !== undefined && index >= 0 && (fresh || loop?.recovery === wake.attempt) && canAdmit(wake, ctx);
    const projected = messages.filter(message => {
      const details = asyncRecoveryDetails(message);
      return !details || (keep && details.attempt === wake.attempt);
    });
    if (projected.length !== messages.length) return { messages: projected };
  });
  pi.on("agent_end", ({ messages, awaitingAsyncWork }, ctx) => {
    // A stock host without a request-local admission gate must wait for the
    // native job result; do not turn a stale wake into a user interrupt.
    if (!pi.sendGuardedMessage || !awaitingAsyncWork || !loop || loop.input !== operatorInput || loop.wait ||
      ctx.isIdle?.() !== true || ctx.hasPendingMessages?.() !== false || ctx.ui.getEditorText?.().trim() !== "") return;
    const goalId = eligibleGoal(ctx);
    if (!goalId) return;
    const sessionId = ctx.sessionManager.getSessionId();
    if (asyncSent?.sessionId === sessionId && asyncSent.goalId === goalId) return;
    const jobs = ctx.getAsyncJobSnapshot?.();
    if (!jobs?.running.length || jobs.delivery.delivering || jobs.delivery.queued || jobs.delivery.pendingJobIds.length) return;
    const last = messages.findLast(message => message.role === "assistant");
    if (typeof loop.final !== "number" || last?.timestamp !== loop.final ||
      last.stopReason !== "stop" || !messageText(last).trim()) return;
    if (!hasOpenTodos(ctx, goalId)) return;
    const entries = ctx.sessionManager.getEntries?.() ?? ctx.sessionManager.getBranch();
    if (entries.some(entry => {
      if (entry.type !== "custom_message" || entry.customType !== asyncRecoveryType || entry.attribution !== "agent") return false;
      const details = record(entry.details);
      return details?.sessionId === sessionId && details.goalId === goalId;
    })) return;
    const details = { sessionId, goalId, attempt: crypto.randomUUID() };
    const wake = { ...details, input: operatorInput };
    asyncSent = wake;
    void pi.sendGuardedMessage(
      { customType: asyncRecoveryType, content: asyncRecovery, display: false, attribution: "agent", details },
      () => canAdmit(wake, ctx),
    ).catch(error => {
      ctx.ui.notify(`SUPER recovery could not start: ${error instanceof Error ? error.message : String(error)}`, "warning");
    });
  });
  // Recover from native automatic turns that stopped without advancing.
  return ({ messages, stop_hook_active }: SuperStopEvent, ctx: SuperContext): string | undefined => {
    const admission = submitted;
    submitted = undefined;
    const session = ctx.sessionManager.getSessionId();
    const goal = ctx.sessionModes?.getState().goal;
    if (!admission || admission.session !== session || goal?.status !== "active" ||
      typeof goal.objective !== "string" || ctx.hasPendingMessages?.() ||
      (ctx.mode === "tui" && !host?.enabled(ctx))) {
      previous = undefined;
      return;
    }

    // The extension event can include earlier turns. Look only after the
    // native input admitted in this run, not at tool history or reply prose.
    const start = messages.findLastIndex(message => message.timestamp === admission.timestamp && continuationKind(message) === admission.kind);
    if (start < 0) return;
    const turn = messages.slice(start + 1);
    if (turn.findLast(message => message.role === "assistant")?.stopReason !== "stop") return;
    const activity = toolActivity(turn);
    const repeated = previous?.session === session && previous.objective === goal.objective &&
      Bun.deepEquals(previous.activity, activity);
    previous = { session, objective: goal.objective, activity };
    // A recovery that does real work hands back to native scheduling. Never
    // start another recovery for the same no-progress run.
    if (admission.kind === "native" && !stop_hook_active && (activity.length === 0 || repeated)) return recovery;
  };
}
