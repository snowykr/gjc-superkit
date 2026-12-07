// Run: bun tests/super-goal-host-check.ts [--async-wake | --async-wake-stock | --async-wake-baseline |
//   --async-wake-stopped | --async-wake-delayed-stop | --async-wake-stale-dispatch | --async-wake-late-stop |
//   --async-wake-benign-command | --async-wake-native-disabled | --async-wake-existing-todo | --async-wake-rejected-wait]
// Requires Bun with POSIX Terminal support and omp (or set OMO_SUPER_GOAL_OMP to its path).
// Exercises the editor, not RPC prompt text or a programmatic sendUserMessage.
import { strict as assert } from "node:assert";
import { EventEmitter } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, watch, writeFileSync, type FSWatcher } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

type RecordValue = Record<string, any>;
const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const model = "gemini-4-argon";
const wakeStock = process.argv.includes("--async-wake-stock");
const wakeBaseline = process.argv.includes("--async-wake-baseline");
const wakeStopped = process.argv.includes("--async-wake-stopped");
const wakeDelayedStop = process.argv.includes("--async-wake-delayed-stop");
const wakeStaleDispatch = process.argv.includes("--async-wake-stale-dispatch");
const wakeLateStop = process.argv.includes("--async-wake-late-stop");
const wakeBenignCommand = process.argv.includes("--async-wake-benign-command");
const wakeNativeDisabled = process.argv.includes("--async-wake-native-disabled");
const wakeExistingTodo = process.argv.includes("--async-wake-existing-todo");
const wakeRejectedWait = process.argv.includes("--async-wake-rejected-wait");
const holdRecoveryContext = wakeStaleDispatch || wakeLateStop || wakeBenignCommand;
const wakeProbe = wakeStock || wakeBaseline || wakeStopped || wakeDelayedStop || holdRecoveryContext || wakeNativeDisabled ||
  wakeExistingTodo || wakeRejectedWait || process.argv.includes("--async-wake");
const expectRecovery = wakeProbe && !wakeStock && !wakeBaseline && !wakeStopped && !wakeDelayedStop && !holdRecoveryContext && !wakeNativeDisabled;
const jobRequest = wakeExistingTodo ? 4 : 3;
const waitRequest = jobRequest + 1;
const partialRequest = wakeRejectedWait ? waitRequest + 1 : waitRequest;
const resultRequest = partialRequest + (expectRecovery ? 3 : 1);
const objective = 'super superstack orchestrate preserve the full objective: 한글, "quoted path", and the final criterion END-OF-GOAL';
const followup = "super keep the original goal and check FOLLOWUP-DO-NOT-REPLACE";
const firstChunk = "SUPER-GOAL-INITIAL-STREAM";
const events = new EventEmitter();
const deadline = new AbortController();
let phase = "starting TUI";
let terminalOutput = "";
let stopping = false;
let sessionFile: string | undefined;
let requestCount = 0;
let drainingFollowup = false;
const goals: RecordValue[] = [];
const wakeMarker = "SUPER-ASYNC-WAKE-RESULT";
const independentFile = "independent.txt";
const todoItems = ["Collect the local job output", "Verify the fixture"];
const rejectedWaitMarker = "SUPER-PROBE-NATIVE-WAIT-REJECTED";
const recoveryType = "omo-ultrawork:goal-async-recovery";
const stopCommand = "/stop-continuation";
const superstackState = "omp-superstack:state";
const jobRelease = Promise.withResolvers<void>();
const stopInputRelease = wakeDelayedStop ? Promise.withResolvers<void>() : undefined;
const recoveryContextRelease = holdRecoveryContext ? Promise.withResolvers<void>() : undefined;
const streams = new Map<number, () => void>();
const fail = (error: unknown) => { if (!deadline.signal.aborted) deadline.abort(error); };
const timer = setTimeout(() => fail(new Error(`TUI goal deadline at ${phase}; requests=${requestCount}`)), 60000);
const interrupted = () => fail(new Error("TUI goal probe interrupted"));
process.on("SIGINT", interrupted);
process.on("SIGTERM", interrupted);

// Call before the action that can emit the event. No timers or polling for readiness.
function expectEvent(type: string, predicate: (value: RecordValue) => boolean = () => true): Promise<RecordValue> {
  const { promise, resolve: resolveEvent, reject } = Promise.withResolvers<RecordValue>();
  const cleanup = () => { events.off(type, receive); deadline.signal.removeEventListener("abort", abort); };
  const abort = () => { cleanup(); reject(deadline.signal.reason); };
  const receive = (value: RecordValue) => {
    if (!predicate(value)) return;
    cleanup();
    resolveEvent(value);
  };
  events.on(type, receive);
  deadline.signal.addEventListener("abort", abort, { once: true });
  if (deadline.signal.aborted) abort();
  // Some subscriptions intentionally precede other awaited subscriptions.
  void promise.catch(() => {});
  return promise;
}
function journal(): RecordValue[] {
  if (!sessionFile || !existsSync(sessionFile)) return [];
  // A filesystem notification can arrive during an append; only parse complete JSONL rows.
  return readFileSync(sessionFile, "utf8").split("\n").slice(0, -1).filter(Boolean).map(line => JSON.parse(line));
}
function goalRecords(rows: RecordValue[]): RecordValue[] {
  return rows.filter(row => row.type === "mode_change" && (row.mode === "goal" || row.mode === "goal_paused") && row.data?.goal);
}
function isSavedStop(row: RecordValue): boolean {
  return row.customType === "omo-ultrawork:continuation" && row.data?.stopped === true;
}
function assertOpenTodoSnapshot(message: RecordValue, operation: "init" | "view"): void {
  assert.equal(message.isError, false, `the native TODO ${operation} must succeed`);
  assert.equal(message.details?.op, operation);
  const tasks: RecordValue[] = message.details.phases.flatMap((phase: RecordValue) => phase.tasks);
  assert.deepEqual(tasks.map(task => task.content), todoItems);
  assert(tasks.every(task => task.status === "pending" || task.status === "in_progress"), "the fixture TODOs must remain open");
}

async function checkAsyncWake(goalRequest: RecordValue, goalId: string, cwd: string): Promise<void> {
  phase = "waiting for native async pause and result wake";
  const paused = expectEvent("probe_agent_end", event => event.awaitingAsyncWork === true);
  const launched = expectEvent("probe_job_started");
  const recovery = expectEvent("message_end", event => event.message?.customType === recoveryType);
  const partial = expectEvent("provider", event => event.number === partialRequest);
  const delivered = expectEvent("message_end", event => event.message?.customType === "async-result" && JSON.stringify(event.message.content).includes(wakeMarker));
  const woke = expectEvent("provider", event => event.number === resultRequest);
  const dispatchHeld = recoveryContextRelease ? expectEvent("probe_recovery_context") : undefined;
  const viewResult = wakeExistingTodo ? expectEvent("message_end", event =>
    event.message?.role === "toolResult" && event.message.toolName === "todo" && event.message.details?.op === "view") : undefined;
  const waitCall = wakeRejectedWait ? expectEvent("provider", event => event.number === waitRequest) : undefined;
  const waitResult = wakeRejectedWait ? expectEvent("message_end", event =>
    event.message?.role === "toolResult" && event.message.toolName === "wait") : undefined;
  let stopHooks = 0;
  let nativeContinuations = 0;
  let toolResults = 0;
  events.on("probe_session_stop", () => { stopHooks++; });
  events.on("message_end", event => {
    if (event.message?.customType === "goal-continuation") nativeContinuations++;
    if (event.message?.role === "toolResult") toolResults++;
  });
  streams.get(goalRequest.number)!();
  if (viewResult) {
    phase = "reading the open native TODOs after goal creation";
    assertOpenTodoSnapshot((await viewResult).message, "view");
  }
  if (waitCall && waitResult) {
    phase = "rejecting a native wait while the job is running";
    const [{ body }] = await Promise.all([waitCall, launched]);
    assert(body.tools?.some((tool: RecordValue) => tool.function?.name === "wait"), "the provider must be offered the native wait tool");
    streams.get(waitRequest)!();
    const { message } = await waitResult;
    assert.equal(message.isError, true, "the host must reject the wait rather than authorize it");
    assert(JSON.stringify(message.content).includes(rejectedWaitMarker), "the wait must reach the fixture's native tool veto");
  }
  await Promise.all([launched, partial]);
  phase = "waiting for native async pause with the job held";
  let delayedStopFinished: Promise<RecordValue> | undefined;
  if (wakeStopped) {
    assert(terminal);
    const stopped = expectEvent("terminal", event => /native\s+goal\s+pause\s+not\s+confirmed/.test(event.text));
    terminal.write(`${stopCommand}\r`);
    await stopped;
  } else if (stopInputRelease) {
    assert(terminal);
    phase = "holding the submitted stop in the interactive input hook";
    const admitted = expectEvent("input", event => event.source === "interactive" && event.text === stopCommand);
    delayedStopFinished = expectEvent("terminal", event => /SUPER\s+continuation\s+stopped\s+for\s+this\s+session/.test(event.text));
    terminal.write(`${stopCommand}\r`);
    await admitted;
    assert(streams.has(partialRequest), "Enter must submit the stop before the final model response settles");
  }
  streams.get(partialRequest)!();
  await paused;
  assert.equal(stopHooks, 0, "the open run should defer session_stop while the job can wake it");
  assert.equal(goals.at(-1)?.goal.id, goalId);
  assert.equal(goals.at(-1)?.goal.status, "active");
  const toolsAtPause = toolResults;
  if (dispatchHeld && recoveryContextRelease) {
    phase = "waiting for the guarded recovery to start preparing model context";
    assert(terminal);
    await dispatchHeld;
    phase = "submitting the operator command while the recovery context and job are held";
    const command = wakeBenignCommand ? "/superstack" : stopCommand;
    const acknowledgment = wakeBenignCommand ? /Superstack\s+enabled\s+for\s+this\s+branch/ : /SUPER\s+continuation\s+stopped\s+for\s+this\s+session/;
    const commandFinished = expectEvent("terminal", event => acknowledgment.test(event.text));
    if (wakeBenignCommand) assert.notEqual(journal().findLast(row => row.customType === superstackState)?.data, true);
    terminal.write(`${command}\r`);
    await commandFinished;
    const rows = journal();
    if (wakeBenignCommand) {
      assert.equal(rows.findLast(row => row.customType === superstackState)?.data, true, "bare /superstack must persist its enabled state");
      assert(!rows.some(isSavedStop), "bare /superstack is not a stop command");
    } else {
      assert(rows.some(isSavedStop), "the stop must already be saved before releasing model context");
    }
    assert.equal(requestCount, partialRequest, "the recovery must still be held before dispatch");
    phase = "letting the host settle the veto while the job is still held";
    // A request-local veto can settle normally; it need not abort the session.
    const vetoSettled = expectEvent("probe_agent_end");
    recoveryContextRelease.resolve();
    await vetoSettled;
    assert.equal(requestCount, partialRequest, "stale recovery must not reach the provider");
  }
  if (expectRecovery) {
    phase = "running the one-time SUPER recovery before the job result";
    const waitingAgain = expectEvent("probe_agent_end", event => event.awaitingAsyncWork === true);
    const secondPartial = expectEvent("provider", event => event.number === resultRequest - 1);
    const notice = await recovery;
    assert.equal(notice.message.details.goalId, goalId);
    await secondPartial;
    assert.equal(readFileSync(join(cwd, independentFile), "utf8"), "verified\n");
    streams.get(resultRequest - 1)!();
    await waitingAgain;
    assert.equal(requestCount, resultRequest - 1, "the same open work must not start a second recovery");
  } else {
    assert.equal(requestCount, partialRequest, "the ordinary turn should hand off to the pending job");
    assert.equal(toolResults, toolsAtPause, "a held job must not enable an independent tool call");
  }
  if (stopInputRelease && delayedStopFinished) {
    assert(!journal().some(isSavedStop), "the stop command must still be blocked in its input hook at model settle");
    stopInputRelease.resolve();
    await delayedStopFinished;
    assert(journal().some(isSavedStop), "the real stop command must save its stop after the input hook is released");
  }
  phase = "delivering the native job result";
  jobRelease.resolve();
  await delivered;
  const resumed = await woke;
  const resumedContext = JSON.stringify(resumed.body);
  assert(resumedContext.includes(wakeMarker), "delivery must reach the real provider request");
  if (!expectRecovery) {
    assert(!resumedContext.includes("one-time recovery turn"), "the native result must not carry rejected recovery instructions");
    assert.equal(toolResults, toolsAtPause, "no independent tool ran before native result delivery");
    assert(!existsSync(join(cwd, independentFile)), "no independent file was written");
  }
  assert.equal(nativeContinuations, 0, "the native goal scheduler should not submit while the run is open");
  const rows = journal();
  if (wakeBenignCommand) {
    assert(!rows.some(isSavedStop), "the benign command and veto must not create a stop");
    assert(!goalRecords(rows).some(row => row.mode === "goal_paused" && row.data.goal.id === goalId), "the benign veto must not pause the native goal");
    assert.equal(goals.at(-1)?.goal.id, goalId);
    assert.equal(goals.at(-1)?.goal.status, "active");
  }
  const receipts = rows.filter(row => row.customType === recoveryType);
  assert.equal(receipts.length, expectRecovery ? 1 : 0);
  if (wakeExistingTodo) {
    const todo = rows.findIndex(row => row.message?.role === "toolResult" && row.message.toolName === "todo" && row.message.details?.op === "init");
    const owner = rows.findIndex(row => row.customType === "omo-ultrawork:goal-owner" && row.data?.goalId === goalId);
    assert(todo !== -1 && todo < owner, "the native TODO commit must predate SUPER's ownership record");
  }
  console.log(JSON.stringify({ status: "PASS", scenario: wakeBenignCommand ? "bare /superstack enabled routing without pausing the goal; native job woke without recovery" :
    wakeLateStop ? "stop after Superkit's context hook vetoed recovery before provider dispatch; native job woke" :
    wakeStaleDispatch ? "stop before Superkit's context hook vetoed recovery before provider dispatch; native job woke" :
    wakeDelayedStop ? "stop submitted before settle and held in the input hook; native job woke without recovery" :
    wakeNativeDisabled ? "empty native continuation modes left the job to deliver without recovery" :
    wakeExistingTodo ? "open native TODOs from before the goal recovered once before job delivery" :
    wakeRejectedWait ? "a rejected native wait did not prevent recovery before job delivery" :
    expectRecovery ? "independent work ran once before job delivery" :
    wakeStopped ? "explicit SUPER stop left the job to deliver without recovery" :
    wakeStock ? "stock OMP without guarded admission woke only for native job delivery" : "flag-disabled SUPER left native OMP to deliver the job",
    stopHooks, nativeContinuations, recoveryTurns: receipts.length, requests: requestCount }));
}
const root = mkdtempSync(join(tmpdir(), "omo-super-goal-tui-"));
let terminal: Bun.Terminal | undefined;
let child: Bun.Subprocess | undefined;
let server: Bun.Server<undefined> | undefined;
let watcher: FSWatcher | undefined;
try {
  const cwd = join(root, "work");
  const sessions = join(root, "sessions");
  const home = join(root, "home");
  const configDirName = ".omp";
  const agentDir = join(home, configDirName, "agent");
  for (const path of [cwd, sessions, agentDir]) mkdirSync(path, { recursive: true });
  const config = join(root, "probe.yml");
  // The scripted provider handles goal turns, not the editor's side-channel predictions.
  writeFileSync(config, `goal:\n  enabled: true\n  continuationModes: ${wakeProbe && !wakeNativeDisabled ? "[interactive]" : "[]"}\ncomposer:\n  predictions: false\ncompaction:\n  enabled: false\nmemory:\n  backend: off\nstartup:\n  setupWizard: false\n  quiet: true\n${wakeProbe ? "features:\n  unexpectedStopDetection: none\n" : ""}${wakeExistingTodo ? "todo:\n  reminders: false\n" : ""}`);
  watcher = watch(sessions, { recursive: true }, () => {
    try { events.emit("journal", { rows: journal() }); } catch (error) { fail(error); }
  });
  watcher.on("error", fail);
  server = Bun.serve({
    hostname: "127.0.0.1", port: 0, idleTimeout: 0,
    async fetch(request) {
      try {
        const path = new URL(request.url).pathname;
        if (path === "/job" && wakeProbe) {
          events.emit("probe_job_started", {});
          await jobRelease.promise;
          return new Response(`${wakeMarker}\n`);
        }
        if (request.method !== "POST") return new Response("POST required", { status: 405 });
        const body = await request.json() as RecordValue;
        if (path === "/events") {
          const event = body.event as RecordValue;
          if (event.type === "session_start") {
            assert.equal(typeof body.sessionFile, "string", "host must allocate a persisted session");
            const location = relative(sessions, body.sessionFile);
            assert(location && !location.startsWith("..") && !location.startsWith("/"), "session must stay in owned session-dir");
            sessionFile = body.sessionFile;
          }
          if (event.type === "goal_updated") goals.push(event);
          if (event.type === "message_end" && event.message?.stopReason === "error") fail(new Error(JSON.stringify(event)));
          events.emit(event.type, event);
          if (stopInputRelease && event.type === "input" && event.source === "interactive" && event.text === stopCommand) {
            // The host awaits this response before dispatching the real slash command.
            await stopInputRelease.promise;
          }
          if (event.type === "probe_recovery_context") await recoveryContextRelease?.promise;
          return new Response("ok");
        }
        assert.equal(path, "/v1/chat/completions", "only the local SSE model endpoint is permitted");
        const number = ++requestCount;
        assert(number <= (wakeProbe ? resultRequest : 6), "unexpected continuation or provider retry loop");
        let call: { name: string; args: RecordValue } | undefined;
        if (wakeProbe) {
          if (number === (wakeExistingTodo ? 1 : 2)) {
            call = { name: "todo", args: { op: "init", items: todoItems } };
          } else if (wakeExistingTodo && number === 3) {
            // Native view is read-only: this proves the old list persisted without replacing it.
            call = { name: "todo", args: { op: "view" } };
          } else if (number === jobRequest) {
            call = { name: "bash", args: { command: `curl -fsS --max-time 16 '${new URL("/job", request.url)}'`, async: true, timeout: 20 } };
          } else if (wakeRejectedWait && number === waitRequest) {
            call = { name: "wait", args: {} };
          } else if (expectRecovery && number === partialRequest + 1) {
            assert(JSON.stringify(body).includes("one-time recovery turn"), "the job must still be paused while SUPER starts recovery");
            call = { name: "bash", args: { command: `printf '%s\\n' verified >> ${independentFile}` } };
          } else if (number === resultRequest) {
            assert(JSON.stringify(body).includes(wakeMarker), "only the native job result may wake the pending run at this checkpoint");
          }
        }
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            const send = (value: unknown) => controller.enqueue(new TextEncoder().encode(`data: ${typeof value === "string" ? value : JSON.stringify(value)}\n\n`));
            const sendDelta = (delta: RecordValue) => send({ id: `goal-probe-${number}`, object: "chat.completion.chunk", choices: [{ index: 0, delta, finish_reason: null }] });
            if (!call || number === 1) sendDelta({ role: "assistant", content: number === 1 ? firstChunk : `SUPER-GOAL-STREAM-${number}` });
            if (call) sendDelta({ role: "assistant", tool_calls: [{ index: 0, id: `goal-call-${number}`, type: "function", function: { name: call.name, arguments: JSON.stringify(call.args) } }] });
            streams.set(number, () => {
              streams.delete(number);
              send({ id: `goal-probe-${number}`, object: "chat.completion.chunk", choices: [{ index: 0, delta: {}, finish_reason: call ? "tool_calls" : "stop" }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } });
              send("[DONE]");
              controller.close();
            });
          },
          cancel() { streams.delete(number); },
        });
        events.emit("provider", { number, body });
        if (wakeProbe && (number === jobRequest || (expectRecovery && number === partialRequest + 1))) streams.get(number)?.();
        // Drain only already-queued goal steering if the follow-up lands between turns.
        // Stop on its exact provider-request evidence, never on an elapsed delay.
        if (drainingFollowup && !JSON.stringify(body).includes("FOLLOWUP-DO-NOT-REPLACE")) streams.get(number)?.();
        return new Response(stream, { headers: { "content-type": "text/event-stream" } });
      } catch (error) {
        fail(error);
        return new Response(String(error), { status: 500 });
      }
    },
  });
  const started = expectEvent("session_start");
  const streaming = expectEvent("message_update", event => event.assistantMessageEvent?.type === "text_delta" && event.assistantMessageEvent.delta === firstChunk);
  terminal = new Bun.Terminal({
    cols: 120, rows: 40,
    data(_terminal, data) {
      terminalOutput = (terminalOutput + new TextDecoder().decode(data)).slice(-16000);
      events.emit("terminal", { text: Bun.stripANSI(terminalOutput) });
    },
  });
  child = Bun.spawn([
    process.env.OMO_SUPER_GOAL_OMP ?? "omp", "--offline", "--no-extensions",
    // Late stop holds model context after Superkit has already projected it.
    ...((wakeDelayedStop || wakeStaleDispatch || wakeBenignCommand)
      ? ["-e", join(repo, "tests/fixtures/super-goal-provider.ts"), "-e", join(repo, "index.ts")]
      : ["-e", join(repo, "index.ts"), "-e", join(repo, "tests/fixtures/super-goal-provider.ts")]),
    "--model", `omo-super-probe/${model}`, "--cwd", cwd, "--session-dir", sessions,
    // Register the native goal tool and, for the wake scenario, real TODO and job tools.
    "--config", config, "--tools", wakeRejectedWait ? "goal,todo,bash,wait" : wakeProbe ? "goal,todo,bash" : "goal", "--no-skills", "--no-rules", "--no-title", "--no-lsp", "--no-prewalk",
    ...(wakeProbe ? ["--approval-mode", "yolo"] : []),
    ...(wakeBaseline ? ["--omo-ulw-continuation-disabled"] : []),
    "Keep this local model stream open for the terminal input regression.",
  ], {
    cwd, terminal, timeout: 65000, killSignal: "SIGKILL",
    env: {
      PATH: process.env.PATH, LANG: process.env.LANG ?? "en_US.UTF-8", TMPDIR: process.env.TMPDIR ?? tmpdir(),
      HOME: home, USERPROFILE: home, PI_CONFIG_DIR: configDirName, PI_CODING_AGENT_DIR: agentDir, TERM: "xterm-256color",
      OMO_SUPER_PROBE_BASE_URL: `http://127.0.0.1:${server.port}/v1`,
      OMO_SUPER_GOAL_EVENTS_URL: `http://127.0.0.1:${server.port}/events`,
      OMO_SUPER_ASYNC_WAKE_PROBE: wakeProbe ? "1" : "",
      OMO_SUPER_GOAL_REJECT_WAIT: wakeRejectedWait ? rejectedWaitMarker : "",
      OMO_SUPER_GOAL_HOLD_CONTEXT: holdRecoveryContext ? "1" : "",
      OMO_SUPER_PROBE_PROVIDER: "", OMO_SUPER_PROBE_MODEL: model, OMO_SUPER_PROBE_CONTINUATION: "",
    },
    onExit(_child, code, signal, error) { if (!stopping) fail(error ?? new Error(`TUI exited early: ${code}/${signal}`)); },
  });
  const startup = await started;
  if (wakeStock) assert.equal(startup.guardedMessage, false, "select stock omp without guarded admission for --async-wake-stock");
  if (expectRecovery || holdRecoveryContext) {
    assert.equal(startup.guardedMessage, true, "set OMO_SUPER_GOAL_OMP to an omp with guarded admission for this scenario");
  }
  await streaming; // Actual decoded model delta: startup/editor initialization has finished.
  assert.equal(requestCount, 1);
  assert.equal(goals.filter(event => event.goal).length, 0, "bootstrap must not create a goal");
  const initialGoalEvents = goals.length;

  if (wakeProbe) {
    phase = "settling bootstrap before creating the goal";
    const bootstrapSettled = expectEvent("probe_agent_end");
    const bootstrapNext = wakeExistingTodo ? expectEvent("provider", event => event.number === 2) : undefined;
    const bootstrapTodo = wakeExistingTodo ? expectEvent("message_end", event =>
      event.message?.role === "toolResult" && event.message.toolName === "todo") : undefined;
    streams.get(1)!();
    if (bootstrapNext && bootstrapTodo) {
      const [{ number }, { message }] = await Promise.all([bootstrapNext, bootstrapTodo]);
      assertOpenTodoSnapshot(message, "init");
      assert.equal(goals.filter(event => event.goal).length, 0, "native TODO creation must predate the goal");
      streams.get(number)!();
    }
    await bootstrapSettled;
    assert.equal(requestCount, wakeExistingTodo ? 2 : 1, "bootstrap must end after its scripted provider response");
  }
  phase = "creating native goal";
  const created = expectEvent("goal_updated", event => event.goal?.status === "active");
  const persisted = expectEvent("journal", event => goalRecords(event.rows).some(row => row.data.goal.objective === objective));
  const goalRequest = expectEvent("provider", event => event.number > 1);
  terminal.write(`/${objective}\r`);
  const creation = await created;
  assert.equal(creation.goal.objective, objective, "native goal must retain the entire normalized /super objective");
  assert.equal(creation.state?.enabled, true);
  assert.equal(typeof creation.goal.id, "string");
  if (!wakeProbe) {
    assert(streams.has(1), "goal must be created before the original stream finishes");
    streams.get(1)!();
  }
  const next = await goalRequest;
  if (wakeExistingTodo) assert.equal(next.number, 3, "the goal must reuse the bootstrap TODO rather than reinitialize it");
  // Persistence may be deferred until the initial assistant message completes.
  events.emit("journal", { rows: journal() });
  await persisted;
  assert(JSON.stringify(next.body).includes("END-OF-GOAL") && JSON.stringify(next.body).includes("<omp-superstack-policy>"), "the next real provider turn must receive both the goal objective and Superstack routing");

  if (wakeProbe) await checkAsyncWake(next, creation.goal.id, cwd);
  else await checkGoalControls(next, creation, initialGoalEvents);
} catch (error) {
  console.error(`TUI goal probe failed at ${phase}\n${terminalOutput}`);
  throw error;
} finally {
  stopping = true;
  clearTimeout(timer);
  process.off("SIGINT", interrupted);
  process.off("SIGTERM", interrupted);
  watcher?.close();
  jobRelease.resolve();
  stopInputRelease?.resolve();
  recoveryContextRelease?.resolve();
  try {
    if (child && child.exitCode === null) child.kill("SIGKILL");
    if (child) await child.exited;
  } finally {
    try {
      terminal?.close();
    } finally {
      try { await server?.stop(true); } finally {
        rmSync(root, { recursive: true, force: true });
        assert(!existsSync(root), "owned probe directory must be removed");
      }
    }
  }
}
console.log(JSON.stringify({ cleanup: "owned OMP exited; terminal and server closed; probe directory removed" }));

async function checkGoalControls(next: RecordValue, creation: RecordValue, initialGoalEvents: number): Promise<void> {
  assert(terminal);
  phase = "preserving native goal across later /super input";
  const admitted = expectEvent("input", event => event.source === "interactive" && event.text === `/${followup}`);
  const followed = expectEvent("provider", event => JSON.stringify(event.body).includes("FOLLOWUP-DO-NOT-REPLACE"));
  const savedFollowup = expectEvent("journal", event => event.rows.some((row: RecordValue) => row.type === "message" && row.message?.role === "user" && JSON.stringify(row.message.content).includes("FOLLOWUP-DO-NOT-REPLACE")));
  terminal.write(`/${followup}\r`);
  await admitted;
  drainingFollowup = true;
  streams.get(next.number)?.();
  const followupRequest = await followed;
  events.emit("journal", { rows: journal() });
  await savedFollowup;
  phase = "connecting planning to the native thinking keyword";
  const thinkingNotice = expectEvent("message_end", event => event.message?.customType === "ultrathink-notice");
  const planningRequest = expectEvent("provider", event => JSON.stringify(event.body).includes("TUI-NATIVE-PLAN"));
  const planningInput = expectEvent("input", event => event.text === "/super-plan ultrathink TUI-NATIVE-PLAN");
  drainingFollowup = false;
  terminal.write("/super-plan TUI-NATIVE-PLAN\r");
  await planningInput;
  streams.get(followupRequest.number)?.();
  await thinkingNotice;
  const planning = await planningRequest;
  const records = goalRecords(journal());
  assert(records.length > 0, "success requires a persisted native mode_change, not a SUPER policy marker");
  for (const row of records) {
    assert.equal(row.data.goal.id, creation.goal.id, "follow-up must not replace native goal identity");
    assert.equal(row.data.goal.objective, objective, "follow-up must not replace the objective");
  }
  for (const event of goals.slice(initialGoalEvents)) {
    assert.equal(event.goal?.id, creation.goal.id, "native goal must not be dropped or replaced");
    assert.equal(event.goal?.objective, objective);
    assert.equal(event.goal?.status, "active");
  }
  phase = "stopping during an active turn";
  const busy = expectEvent("terminal", event => /native\s+goal\s+pause\s+not\s+confirmed/.test(event.text));
  terminal.write(`${stopCommand}\r`);
  await busy;
  assert.equal(goals.at(-1)?.goal?.status, "active", "busy mode control must not claim to have paused the active goal");
  assert(streams.has(planning.number), "stop must not abort the in-flight model turn");
  const idle = expectEvent("probe_idle", event => event.label === "planning");
  terminal.write("/super-probe-wait-idle planning\r");
  streams.get(planning.number)?.();
  await idle;

  phase = "pausing the owned goal while idle";
  const paused = expectEvent("goal_updated", event => event.goal?.status === "paused");
  const stopFinished = expectEvent("terminal", event => /its\s+native\s+goal\s+was\s+paused/.test(event.text));
  terminal.write(`${stopCommand}\r`);
  assert.equal((await paused).goal.id, creation.goal.id);
  // This acknowledgment is printed after the extension saves the stop. The
  // directory watcher can miss later appends to an already existing journal.
  await stopFinished;
  phase = "observing the persisted stop";
  assert(journal().some(row => isSavedStop(row) && row.data?.pausedGoalId === creation.goal.id),
    "the stop must be journaled with the paused goal's identity");
  assert.equal(requestCount, planning.number, "stopping while idle is not a model input");

  phase = "leaving the goal paused across ordinary input";
  const ordinary = expectEvent("provider", event => JSON.stringify(event.body).includes("TUI-ORDINARY-STOPPED"));
  terminal.write("TUI-ORDINARY-STOPPED\r");
  const ordinaryRequest = await ordinary;
  assert(JSON.stringify(ordinaryRequest.body).includes("<omp-ulw-continuation-paused>"));
  const ordinaryIdle = expectEvent("probe_idle", event => event.label === "ordinary");
  terminal.write("/super-probe-wait-idle ordinary\r");
  streams.get(ordinaryRequest.number)?.();
  await ordinaryIdle;
  assert.equal(goals.at(-1)?.goal.status, "paused");

  phase = "explicitly resuming the same goal";
  const resumed = expectEvent("goal_updated", event => event.goal?.status === "active");
  const resumeFinished = expectEvent("terminal", event => /native\s+goal\s+resumed/.test(event.text));
  terminal.write("/resume-continuation\r");
  assert.equal((await resumed).goal.id, creation.goal.id);
  await resumeFinished;
  const rows = journal();
  assert.equal(rows.findLast(row => row.customType === "omo-ultrawork:continuation")?.data?.stopped, false, "resume must lift the journaled stop");
  const afterControls = goalRecords(rows);
  for (const row of afterControls) {
    assert.equal(row.data.goal.id, creation.goal.id, "controls must preserve goal ID");
    assert.equal(row.data.goal.objective, objective, "controls must preserve objective");
  }
  assert(afterControls.some(row => row.mode === "goal_paused"));
  assert.equal(afterControls.at(-1)?.data.goal.status, "active");
  assert.equal(requestCount, ordinaryRequest.number, "the native bridge changes mode, not prompt delivery");
  console.log(JSON.stringify({ status: "PASS", requests: requestCount, goalId: creation.goal.id, objective, nativeGoalEvents: goals.length, persistedGoalRecords: afterControls.length, scenarios: ["PTY /super during active stream", "persisted mode_change goal", "later /super preserves goal", "PTY /super-plan activates native ultrathink", "busy stop refusal; idle stop and explicit resume preserve the owned goal"] }));
}
