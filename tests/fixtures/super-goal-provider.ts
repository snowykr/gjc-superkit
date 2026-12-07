import registerProvider from "./super-provider";

interface ProbeContext {
  cwd: string;
  sessionManager: { getSessionId(): string; getSessionFile(): string | undefined };
}
type ProbeApi = Parameters<typeof registerProvider>[0] & {
  readonly sendGuardedMessage?: unknown;
  on(event: "input" | "goal_updated" | "message_update" | "message_end" | "agent_end" | "session_stop", handler: (event: Record<string, unknown>, ctx: ProbeContext) => Promise<void>): void;
  on(event: "tool_call", handler: (event: { toolName: string }) => { block: true; reason: string } | undefined): void;
  on(event: "context", handler: (event: { messages: readonly Record<string, unknown>[] }, ctx: ProbeContext) => Promise<void>): void;
  registerCommand(name: string, command: { description: string; handler: (args: string, ctx: ProbeContext & { waitForIdle(): Promise<void> }) => Promise<void> }): void;
};

// Observe the real host and optionally veto a wait through its native tool gate.
export default function probe(pi: ProbeApi): void {
  registerProvider(pi);
  const endpoint = process.env.OMO_SUPER_GOAL_EVENTS_URL;
  if (!endpoint) throw new Error("Missing local goal probe event endpoint");
  const url = new URL(endpoint);
  if (url.hostname !== "127.0.0.1" || url.protocol !== "http:") throw new Error("Goal probe requires a loopback endpoint");
  const report = async (event: unknown, ctx: ProbeContext): Promise<void> => {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ event, sessionFile: ctx.sessionManager.getSessionFile() }),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error(`Goal probe event delivery failed: ${response.status}`);
  };
  pi.on("session_start", (_event, ctx) => report({
    type: "session_start", guardedMessage: typeof pi.sendGuardedMessage === "function",
  }, ctx as ProbeContext));
  pi.on("input", report);
  pi.on("goal_updated", report);
  pi.on("message_update", report);
  pi.on("message_end", report);
  if (process.env.OMO_SUPER_ASYNC_WAKE_PROBE) {
    pi.on("agent_end", (event, ctx) => report({ type: "probe_agent_end", awaitingAsyncWork: event.awaitingAsyncWork }, ctx));
    pi.on("session_stop", (_event, ctx) => report({ type: "probe_session_stop" }, ctx));
  }
  if (process.env.OMO_SUPER_GOAL_HOLD_CONTEXT) {
    let reached = false;
    pi.on("context", async (event, ctx) => {
      if (reached || !event.messages.some(message => message.customType === "omo-ultrawork:goal-async-recovery")) return;
      reached = true;
      await report({ type: "probe_recovery_context" }, ctx);
    });
  }
  const rejectWait = process.env.OMO_SUPER_GOAL_REJECT_WAIT;
  if (rejectWait) pi.on("tool_call", event => {
    if (event.toolName === "wait") return { block: true, reason: rejectWait };
  });
  pi.registerCommand("super-probe-wait-idle", {
    description: "Observe the current test session settling",
    handler: async (label, ctx) => {
      await ctx.waitForIdle();
      await report({ type: "probe_idle", label }, ctx);
    },
  });
}
