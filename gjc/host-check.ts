// Real-process integration check for the pinned release or --binary /absolute/path.
//
// The harness copies the ordinary extension into a temporary native user
// profile, launches the selected binary with a minimal fixture-only
// environment, and proves package-manifest autoload, provider-wire preservation,
// model gating, tool execution, and genuine task subagent metadata. It never
// imports, installs, or activates an SDK and never reads a user profile,
// credential, or real provider payload.
import { strict as assert } from "node:assert";
import { createHash, randomUUID } from "node:crypto";
import { access, copyFile, cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { ADDITION_MARKER, buildBehavior } from "./behavior.ts";
import {
  assertLocalBinaryPath,
  ensureFixtureRoot,
  fixtureRoot,
  relativeFixturePath,
  verifyFixtureBinary,
  verifyLocalBinary,
  type VerifiedFixtureBinary,
} from "./host-fixture.ts";

const CLOSE_MARKER = "</omp-superkit-gjc-astra-sol-additive-v1>";
const HOST_MARKER = "<gajae-code-system-prompt>";
const PROJECT_MARKER = "HOST_FIXTURE_PROJECT_MARKER_DO_NOT_TAMPER";
const CUSTOM_MARKER = "HOST_FIXTURE_CUSTOM_PROMPT_PRESERVED";
const CHILD_ASSIGNMENT_MARKER = "HOST_FIXTURE_CHILD_ASSIGNMENT";
const CHILD_FINAL = "HOST_CHECK_CHILD_FINAL";
const FINAL_TEXT = "HOST_CHECK_FINAL";
const SCRATCH_SENTINEL = "HOST_CHECK_SCRATCH_SENTINEL\n";
const SCRATCH_WRITE = "HOST_CHECK_TOOL_WRITE_OK\n";
const PROVIDER_KEY = "fixture-local-only";
const CHILD_RUN_TIMEOUT_MS = 240_000;
const STANDARD_RUN_TIMEOUT_MS = 120_000;
const CHILD_AWAIT_TIMEOUT_MS = 180_000;

type RunMode = "tool" | "final" | "child" | "acp";

interface RunDefinition {
  label: string;
  runId: string;
  model: string;
  mode: RunMode;
  target: boolean;
  scratchPath: string;
}

interface WireCapture {
  runId: string;
  label: string;
  role: "main" | "child";
  model: string;
  pathSuffix: string;
  stream: boolean;
  baselineHash: string;
  additionCount: number;
  closingCount: number;
  malformedAddition: boolean;
  hasHostMarker: boolean;
  hasProjectMarker: boolean;
  customMarkerCount: number;
  completeGuidance: boolean;
  writeResultVerified: boolean;
  readResultVerified: boolean;
  toolNames: string[];
  toolResultCount: number;
  userHasChildAssignment: boolean;
  toolResultHasChildFinal: boolean;
}

interface Observation {
  runId: string;
  stage: "before" | "after";
  modelId: string | null;
  modelName: string | null;
  kind: string | null;
  taskDepth: number | null;
  hasParentTaskPrefix: boolean;
  hasCurrentAgentType: boolean;
  currentAgentType: string | null;
  tools: string[];
  hashes: string[];
  additions: number;
  version: string | null;
}

interface ToolObservation {
  runId: string;
  toolCallId: string;
  toolName: string;
  isError: boolean;
  textHash: string;
  hasExpectedText: boolean;
}

interface RunState extends RunDefinition {
  started: boolean;
  mainRequests: number;
  childRequests: number;
  taskId: string | null;
  taskIdFound: boolean;
  childFinalSeenInParent: boolean;
  issuedToolCalls: string[];
  expectedMarkers?: number[];
}

interface RunEvidence {
  label: string;
  model: string;
  mode: RunMode;
  target: boolean;
  exit: number;
  stdoutBytes: number;
  stderrBytes: number;
  timings: { ms: number };
}

class HostCheckFailure extends Error {
  readonly stage: string;
  readonly details: Record<string, number | string | boolean>;

  constructor(stage: string, message: string, details: Record<string, number | string | boolean> = {}) {
    super(message);
    this.stage = stage;
    this.details = details;
  }
}

function fail(stage: string, message: string, details: Record<string, number | string | boolean> = {}): never {
  throw new HostCheckFailure(stage, message, details);
}

function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

function countOccurrences(text: string, needle: string): number {
  let count = 0;
  let index = 0;
  for (;;) {
    index = text.indexOf(needle, index);
    if (index < 0) return count;
    count += 1;
    index += needle.length;
  }
}

/** Remove one or more complete additive blocks without retaining their text. */
function stripAdditions(systemText: string): {
  baseline: string;
  additionCount: number;
  closingCount: number;
  malformed: boolean;
} {
  const additionCount = countOccurrences(systemText, ADDITION_MARKER);
  const closingCount = countOccurrences(systemText, CLOSE_MARKER);
  let baseline = systemText;
  let malformed = false;
  for (let index = 0; index < additionCount; index += 1) {
    const start = baseline.indexOf(ADDITION_MARKER);
    if (start < 0) break;
    const end = baseline.indexOf(CLOSE_MARKER, start);
    if (end < 0) {
      malformed = true;
      break;
    }
    const after = end + CLOSE_MARKER.length;
    const beforeText = baseline.slice(0, start).replace(/\n{2,}$/, "");
    const afterText = baseline.slice(after).replace(/^\n{2,}/, "");
    baseline = beforeText.length > 0 && afterText.length > 0 ? `${beforeText}\n\n${afterText}` : beforeText + afterText;
  }
  return { baseline, additionCount, closingCount, malformed };
}

/** Ignore only host-rendered volatile clock and workspace-tree text for cross-run equality. */
function normalizeVolatileBaseline(text: string): string {
  return text
    .replace(/<workspace-tree>[\s\S]*?<\/workspace-tree>/g, "<workspace-tree/>")
    .replace(
      /Today is [^\n]*?the local time is [^\n]*?and the current working directory is '[^']*'\./,
      "Today is <date>, the local time is <time>, and the current working directory is '<cwd>'.",
    );
}

function contentTexts(content: unknown): string[] {
  if (typeof content === "string") return [content];
  if (!Array.isArray(content)) return [];
  const texts: string[] = [];
  for (const part of content) {
    if (typeof part === "string") {
      texts.push(part);
      continue;
    }
    if (part && typeof part === "object") {
      const value = part as { type?: unknown; text?: unknown };
      if (typeof value.text === "string" && (value.type === undefined || value.type === "text")) {
        texts.push(value.text);
      }
    }
  }
  return texts;
}

function messageTexts(messages: unknown, roles: readonly string[]): string[] {
  if (!Array.isArray(messages)) return [];
  const texts: string[] = [];
  for (const message of messages) {
    if (!message || typeof message !== "object") continue;
    const value = message as { role?: unknown; content?: unknown };
    if (typeof value.role !== "string" || !roles.includes(value.role)) continue;
    texts.push(...contentTexts(value.content));
  }
  return texts;
}

function toolNamesFromBody(body: Record<string, unknown>): string[] {
  const tools = body.tools;
  if (!Array.isArray(tools)) return [];
  const names: string[] = [];
  for (const tool of tools) {
    if (!tool || typeof tool !== "object") continue;
    const candidate = tool as { name?: unknown; function?: { name?: unknown } };
    const name = typeof candidate.function?.name === "string" ? candidate.function.name : candidate.name;
    if (typeof name === "string") names.push(name);
  }
  return names.sort();
}

export function summarizeWire(
  run: RunState,
  body: Record<string, unknown>,
  role: "main" | "child",
  pathSuffix: string,
  userText: string,
  observations: readonly Observation[],
  toolObservations: readonly ToolObservation[] = [],
): WireCapture {
  const messages = body.messages;
  const systemText = messageTexts(messages, ["system", "developer"]).join("\n\n");
  const stripped = stripAdditions(systemText);
  const toolText = messageTexts(messages, ["tool", "toolResult"]).join("\n");
  const toolNames = toolNamesFromBody(body);
  const kind = role === "child" ? "sub" : "main";
  const model = typeof body.model === "string" ? body.model : "<unknown>";
  const latestAfter = observations
    .filter(
      observation =>
        observation.runId === run.runId &&
        observation.stage === "after" &&
        observation.kind === kind &&
        ((observation.modelId !== null && observation.modelId === model) ||
          (observation.modelId !== null && (observation.modelId.endsWith(`/${model}`) || model.endsWith(`/${observation.modelId}`)))),
    )
    .at(-1);
  const expectedGuidance = latestAfter ? buildBehavior(kind === "sub", latestAfter.tools) : undefined;
  const start = systemText.indexOf(ADDITION_MARKER);
  const end = start < 0 ? -1 : systemText.indexOf(CLOSE_MARKER, start + ADDITION_MARKER.length);
  const receivedGuidance = start >= 0 && end >= 0 ? systemText.slice(start, end + CLOSE_MARKER.length) : undefined;
  const completeGuidance = expectedGuidance !== undefined && stripped.additionCount === 1 && stripped.closingCount === 1
    && receivedGuidance === expectedGuidance && latestAfter!.hashes.includes(sha256(expectedGuidance));
  const resultMatches = (toolName: "write" | "read"): boolean => {
    const id = `${run.runId}-${toolName}`;
    const wireResults = Array.isArray(messages) ? messages.filter(message => message && typeof message === "object"
      && message.role === "tool" && message.tool_call_id === id) : [];
    const observed = toolObservations.filter(event => event.runId === run.runId && event.toolCallId === id && event.toolName === toolName);
    if (wireResults.length !== 1 || observed.length !== 1 || observed[0]!.isError !== false) return false;
    const result = wireResults[0];
    const text = contentTexts(result.content).join("\n");
    if (result.isError === true || result.error != null || sha256(text) !== observed[0]!.textHash) return false;
    return toolName === "write" || (observed[0]!.hasExpectedText && text.includes(SCRATCH_WRITE.trimEnd()));
  };
  return {
    runId: run.runId,
    label: run.label,
    role,
    model,
    pathSuffix,
    stream: body.stream === true,
    baselineHash: sha256(normalizeVolatileBaseline(stripped.baseline)),
    additionCount: stripped.additionCount,
    closingCount: stripped.closingCount,
    malformedAddition: stripped.malformed,
    hasHostMarker: systemText.includes(HOST_MARKER),
    hasProjectMarker: systemText.includes(PROJECT_MARKER),
    customMarkerCount: countOccurrences(systemText, CUSTOM_MARKER),
    completeGuidance,
    writeResultVerified: resultMatches("write"),
    readResultVerified: resultMatches("read"),
    toolNames,
    toolResultCount: Array.isArray(messages)
      ? messages.filter(message => {
          const value = message as { role?: unknown };
          return value.role === "tool" || value.role === "toolResult";
        }).length
      : 0,
    userHasChildAssignment: userText.includes(CHILD_ASSIGNMENT_MARKER),
    toolResultHasChildFinal: toolText.includes(CHILD_FINAL),
  };
}

function sse(events: ReadonlyArray<Record<string, unknown> | "[DONE]">): Response {
  const payload = `${events
    .map(event => `data: ${typeof event === "string" ? event : JSON.stringify(event)}`)
    .join("\n\n")}\n\n`;
  return new Response(payload, {
    headers: {
      "content-type": "text/event-stream",
      "cache-control": "no-store",
      connection: "keep-alive",
    },
  });
}

function chunk(
  model: string,
  delta: Record<string, unknown>,
  finishReason: string | null = null,
  usage?: Record<string, unknown>,
): Record<string, unknown> {
  return {
    id: "chatcmpl-gjc-host-fixture",
    object: "chat.completion.chunk",
    created: 0,
    model,
    choices: [{ index: 0, delta, finish_reason: finishReason }],
    ...(usage ? { usage } : {}),
  };
}

function toolCallChunk(model: string, id: string, name: string, args: unknown): Record<string, unknown> {
  return chunk(model, {
    role: "assistant",
    tool_calls: [
      {
        index: 0,
        id,
        type: "function",
        function: { name, arguments: JSON.stringify(args) },
      },
    ],
  });
}

function finalChunk(model: string, text: string): Record<string, unknown> {
  return chunk(model, { role: "assistant", content: text });
}

class FixtureProvider {
  readonly requests: WireCapture[] = [];
  readonly observations: Observation[] = [];
  readonly toolObservations: ToolObservation[] = [];
  readonly states = new Map<string, RunState>();
  #server: ReturnType<typeof Bun.serve> | undefined;
  #active: RunState | undefined;

  get baseUrl(): string {
    if (!this.#server) throw new Error("Fixture provider is not running.");
    return `http://127.0.0.1:${this.#server.port}`;
  }

  start(): void {
    this.#server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch: async request => {
        const url = new URL(request.url);
        if (url.pathname === "/observe") {
          if (request.method !== "POST") return new Response("method", { status: 405 });
          const body = (await request.json()) as Observation;
          if (!body || typeof body !== "object" || typeof body.runId !== "string") {
            return new Response("invalid observation", { status: 400 });
          }
          this.observations.push(body);
          return new Response("ok");
        }
        if (url.pathname === "/tool-observe" && request.method === "POST") {
          const body = (await request.json()) as ToolObservation;
          if (!body || typeof body.runId !== "string" || typeof body.toolCallId !== "string") return new Response("invalid observation", { status: 400 });
          this.toolObservations.push(body);
          return new Response("ok");
        }
        if (request.method === "GET") {
          return Response.json({ object: "list", data: [] });
        }
        if (request.method !== "POST") return new Response("not found", { status: 404 });
        const run = this.#active;
        if (!run) return new Response("no active fixture run", { status: 409 });
        const body = (await request.json()) as Record<string, unknown>;
        const messages = body.messages;
        const userText = messageTexts(messages, ["user"]).join("\n");
        const systemText = messageTexts(messages, ["system", "developer"]).join("\n");
        const isChild =
          run.mode === "child" &&
          (userText.includes(CHILD_ASSIGNMENT_MARKER) || systemText.includes("Stay within the parent's assignment"));
        if (isChild) run.childRequests += 1;
        else run.mainRequests += 1;
        const capture = summarizeWire(run, body, isChild ? "child" : "main", url.pathname, userText, this.observations, this.toolObservations);
        this.requests.push(capture);
        return this.#respond(run, body, isChild, capture);
      },
    });
  }

  #respond(
    run: RunState,
    body: Record<string, unknown>,
    isChild: boolean,
    capture: WireCapture,
  ): Response {
    const model = capture.model;
    if (isChild) {
      if (!capture.toolNames.includes("yield")) fail("child-completion-contract", "The genuine child did not expose its required completion tool.");
      return sse([
        toolCallChunk(model, `${run.runId}-yield`, "yield", { result: { data: { summary: CHILD_FINAL } } }),
        chunk(model, {}, "tool_calls", { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 }),
        "[DONE]",
      ]);
    }
    if (run.mode === "final" || run.mode === "acp") {
      return sse([
        finalChunk(model, FINAL_TEXT),
        chunk(model, {}, "stop", { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 }),
        "[DONE]",
      ]);
    }
    if (run.mode === "tool") {
      if (capture.toolResultCount === 0) {
        run.issuedToolCalls.push("write");
        return sse([
          toolCallChunk(model, `${run.runId}-write`, "write", {
            path: run.scratchPath,
            content: SCRATCH_WRITE,
          }),
          chunk(model, {}, "tool_calls"),
          "[DONE]",
        ]);
      }
      if (capture.toolResultCount === 1) {
        run.issuedToolCalls.push("read");
        return sse([
          toolCallChunk(model, `${run.runId}-read`, "read", { path: run.scratchPath }),
          chunk(model, {}, "tool_calls"),
          "[DONE]",
        ]);
      }
      return sse([
        finalChunk(model, FINAL_TEXT),
        chunk(model, {}, "stop", { prompt_tokens: 2, completion_tokens: 1, total_tokens: 3 }),
        "[DONE]",
      ]);
    }

    // Child coverage: task -> actual returned id -> subagent await -> final.
    const toolText = messageTexts(
      (body as { messages?: unknown }).messages,
      ["tool", "toolResult"],
    ).join("\n");
    run.childFinalSeenInParent ||= toolText.includes(CHILD_FINAL);
    if (capture.toolResultCount === 0) {
      run.issuedToolCalls.push("task");
      return sse([
        toolCallChunk(model, `${run.runId}-task`, "task", {
          agent: "executor",
          schema: JSON.stringify({ properties: { summary: { type: "string" } } }),
          tasks: [
            {
              id: "HostChild",
              description: "fixture child",
              assignment: `${CHILD_ASSIGNMENT_MARKER}\n# Target\nDo not edit files or use work tools; skip all tests, gates, and formatters.\n# Acceptance\nUse the host's required completion protocol to return the structured summary ${CHILD_FINAL}.`,
            },
          ],
        }),
        chunk(model, {}, "tool_calls"),
        "[DONE]",
      ]);
    }
    if (capture.toolResultCount === 1) {
      const match = /- `([A-Za-z0-9][A-Za-z0-9_-]*)` \(job `([^`]+)`\)/.exec(toolText);
      if (!match) {
        return sse([
          finalChunk(model, "HOST_CHECK_TASK_ID_MISSING"),
          chunk(model, {}, "stop", { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 }),
          "[DONE]",
        ]);
      }
      run.taskId = match[1] ?? null;
      run.taskIdFound = run.taskId !== null;
      run.issuedToolCalls.push("subagent");
      return sse([
        toolCallChunk(model, `${run.runId}-await`, "subagent", {
          action: "await",
          ids: run.taskId ? [run.taskId] : [],
          condition: "all_terminal",
          timeout_ms: CHILD_AWAIT_TIMEOUT_MS,
          verbosity: "full",
        }),
        chunk(model, {}, "tool_calls"),
        "[DONE]",
      ]);
    }
    return sse([
      finalChunk(model, FINAL_TEXT),
      chunk(model, {}, "stop", { prompt_tokens: 3, completion_tokens: 1, total_tokens: 4 }),
      "[DONE]",
    ]);
  }

  begin(run: RunState): void {
    this.states.set(run.runId, run);
    this.#active = run;
    run.started = true;
  }

  end(run: RunState): void {
    if (this.#active === run) this.#active = undefined;
  }

  stop(): void {
    this.#server?.stop(true);
    this.#server = undefined;
  }
}


const ACP_MODEL_SEQUENCE = ["fixture/gpt-6.2-astra", "fixture/gpt-5.4", "fixture/gpt-6.2-sol", "fixture/gpt-6.2-sol"];
const ACP_EXPECTED_MARKERS = [1, 0, 1, 1];
const ACP_PROMPTS = [
  "ACP_TURN_ONE reply with exactly HOST_CHECK_FINAL.",
  "ACP_TURN_TWO reply with exactly HOST_CHECK_FINAL.",
  "ACP_TURN_THREE reply with exactly HOST_CHECK_FINAL.",
  "ACP_TURN_FOUR reply with exactly HOST_CHECK_FINAL.",
];

interface AcpChild {
  stdin: { write(data: string): unknown; end(): unknown };
  stdout: ReadableStream<Uint8Array>;
  stderr: ReadableStream<Uint8Array>;
  exited: Promise<number>;
  kill(signal?: "SIGKILL" | "SIGTERM" | number): void;
}

interface AcpMessage {
  jsonrpc?: string;
  id?: number;
  method?: string;
  params?: unknown;
  result?: unknown;
  error?: { code?: number; message?: string };
}

interface AcpRunEvidence {
  turns: number;
  stopReasons: string[];
  switchValues: string[];
  currentValues: string[];
  liveModels: string[];
  unsupportedAgentRequests: number;
  sessionClosed: boolean;
  stderrBytes: number;
  ms: number;
}

class AcpClient {
  readonly #child: AcpChild;
  readonly #pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }>();
  readonly #decoder = new TextDecoder();
  readonly #pump: Promise<void>;
  readonly #stderrPump: Promise<void>;
  #nextId = 1;
  #buffer = "";
  #stdoutBytes = 0;
  #stderrBytes = 0;
  #protocolError = false;
  #notifications = 0;
  #unsupportedRequests = 0;
  #turnText = "";
  #stderrText = "";

  constructor(child: AcpChild) {
    this.#child = child;
    this.#pump = this.#readStdout();
    this.#stderrPump = (async () => {
      const decoder = new TextDecoder();
      for await (const chunk of child.stderr) {
        this.#stderrBytes += chunk.byteLength;
        this.#stderrText += decoder.decode(chunk, { stream: true });
      }
    })();
  }

  get stdoutBytes(): number {
    return this.#stdoutBytes;
  }

  get stderrBytes(): number {
    return this.#stderrBytes;
  }

  diagnostic(): string {
    const text = this.#stderrText;
    if (/unknown (?:option|argument)|unrecognized|unexpected argument|invalid.*mode/i.test(text)) return "invalid-cli-arguments";
    if (/cannot find|not found|ENOENT/i.test(text)) return "missing-runtime-component";
    if (/no API key|authentication|credentials/i.test(text)) return "provider-auth";
    if (/retired|removed|no longer supported/i.test(text)) return "retired-interface";
    if (/workspace.*trust|not trusted/i.test(text)) return "workspace-trust";
    return text.trim() ? "unclassified-diagnostic" : "no-diagnostic";
  }

  get notifications(): number {
    return this.#notifications;
  }

  get unsupportedRequests(): number {
    return this.#unsupportedRequests;
  }

  beginTurn(): void {
    this.#turnText = "";
  }

  get turnText(): string {
    return this.#turnText;
  }

  async #readStdout(): Promise<void> {
    const reader = this.#child.stdout.getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        this.#stdoutBytes += value.byteLength;
        this.#buffer += this.#decoder.decode(value, { stream: true });
        this.#drainLines();
      }
      this.#buffer += this.#decoder.decode();
      this.#drainLines();
      const finalLine = this.#buffer.trim();
      this.#buffer = "";
      if (finalLine.length > 0) this.#handleLine(finalLine);
    } catch {
      this.#protocolError = true;
      this.#failAll("ACP stdout read failed");
    } finally {
      this.#failAll("ACP stdout closed");
      reader.releaseLock();
    }
  }

  #drainLines(): void {
    for (;;) {
      const newline = this.#buffer.indexOf("\n");
      if (newline < 0) return;
      const line = this.#buffer.slice(0, newline).trim();
      this.#buffer = this.#buffer.slice(newline + 1);
      if (line.length > 0) this.#handleLine(line);
    }
  }

  #handleLine(line: string): void {
    let message: AcpMessage;
    try {
      message = JSON.parse(line) as AcpMessage;
    } catch {
      this.#protocolError = true;
      this.#failAll("ACP emitted non-JSON stdout");
      return;
    }
    if (message.id !== undefined && message.method === undefined) {
      const pending = this.#pending.get(message.id);
      if (!pending) return;
      this.#pending.delete(message.id);
      clearTimeout(pending.timer);
      if (message.error) {
        pending.reject(new HostCheckFailure("acp-jsonrpc", "ACP request failed.", {
          code: typeof message.error.code === "number" || typeof message.error.code === "string" ? message.error.code : "unknown",
          diagnostic: this.diagnostic(),
          stderrBytes: this.#stderrBytes,
        }));
      } else {
        pending.resolve(message.result);
      }
      return;
    }
    if (message.method && message.id !== undefined) {
      this.#unsupportedRequests += 1;
      this.#send({
        jsonrpc: "2.0",
        id: message.id,
        error: { code: -32601, message: "Unsupported fixture client method" },
      });
      return;
    }
    if (message.method) {
      this.#notifications += 1;
      if (message.method === "session/update") {
        const params = message.params as { update?: { sessionUpdate?: unknown; content?: { type?: unknown; text?: unknown } } } | undefined;
        const update = params?.update;
        if (update?.sessionUpdate === "agent_message_chunk" && update.content?.type === "text" && typeof update.content.text === "string") {
          this.#turnText += update.content.text;
        }
      }
    }
  }

  #send(message: Record<string, unknown>): void {
    this.#child.stdin.write(`${JSON.stringify(message)}\n`);
  }

  #failAll(reason: string): void {
    for (const pending of this.#pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(new HostCheckFailure("acp-stream", reason, { diagnostic: this.diagnostic(), stderrBytes: this.#stderrBytes }));
    }
    this.#pending.clear();
  }

  request<T>(method: string, params: unknown, timeoutMs: number): Promise<T> {
    if (this.#protocolError) {
      return Promise.reject(new HostCheckFailure("acp-protocol", "ACP protocol failure.", {
        diagnostic: this.diagnostic(),
        stderrBytes: this.#stderrBytes,
      }));
    }
    const id = this.#nextId++;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#pending.delete(id);
        reject(new HostCheckFailure("acp-timeout", "ACP request timed out.", {
          diagnostic: this.diagnostic(),
          stderrBytes: this.#stderrBytes,
        }));
      }, timeoutMs);
      this.#pending.set(id, {
        resolve: value => resolve(value as T),
        reject,
        timer,
      });
      try {
        this.#send({ jsonrpc: "2.0", id, method, params });
      } catch (error) {
        this.#pending.delete(id);
        clearTimeout(timer);
        reject(new HostCheckFailure("acp-write", "ACP request write failed.", {
          diagnostic: this.diagnostic(),
          stderrBytes: this.#stderrBytes,
        }));
      }
    });
  }

  async close(): Promise<{ exit: number; timedOut: boolean }> {
    this.#failAll("ACP client closed");
    try {
      this.#child.stdin.end();
    } catch {
      throw new HostCheckFailure("acp-close", "ACP input close failed.", {
        diagnostic: this.diagnostic(),
        stderrBytes: this.#stderrBytes,
      });
    }
    let timedOut = false;
    let exit = await waitForPromise(this.#child.exited, 30_000);
    if (exit === undefined) {
      timedOut = true;
      this.#child.kill("SIGTERM");
      exit = await this.#child.exited;
    }
    try {
      await this.#pump;
      await this.#stderrPump;
    } catch {
      throw new HostCheckFailure("acp-stream", "ACP output stream failed during close.", {
        diagnostic: this.diagnostic(),
        stderrBytes: this.#stderrBytes,
      });
    }
    return { exit, timedOut };
  }
}

async function waitForPromise<T>(promise: Promise<T>, timeoutMs: number): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<undefined>(resolve => {
        timer = setTimeout(() => resolve(undefined), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function flattenAcpOptionValues(options: unknown): string[] {
  if (!Array.isArray(options)) return [];
  const values: string[] = [];
  for (const entry of options) {
    if (!entry || typeof entry !== "object") continue;
    const candidate = entry as { value?: unknown; options?: unknown };
    if (typeof candidate.value === "string") values.push(candidate.value);
    values.push(...flattenAcpOptionValues(candidate.options));
  }
  return values;
}

function acpModelOption(configOptions: unknown): { currentValue: string | null; values: string[] } | undefined {
  if (!Array.isArray(configOptions)) return undefined;
  for (const entry of configOptions) {
    if (!entry || typeof entry !== "object") continue;
    const option = entry as { id?: unknown; category?: unknown; currentValue?: unknown; options?: unknown };
    if (option.id !== "model" && option.category !== "model") continue;
    return {
      currentValue: typeof option.currentValue === "string" ? option.currentValue : null,
      values: flattenAcpOptionValues(option.options),
    };
  }
  return undefined;
}

function modelMatches(value: string, selector: string): boolean {
  const base = value.replace(/:(?:minimal|low|medium|high|xhigh|max|off)$/, "");
  const id = selector.slice(selector.indexOf("/") + 1);
  return value === selector || base === selector || value === id || base === id || value.endsWith(`/${id}`) || base.endsWith(`/${id}`);
}

function resolveAcpModelValue(option: { values: string[] }, selector: string): string {
  const value = option.values.find(candidate => modelMatches(candidate, selector));
  if (!value) {
    fail("acp-model-option", `The live ACP model selector did not advertise ${selector}.`, {
      options: option.values.length,
    });
  }
  return value;
}

async function runAcp(
  binary: VerifiedFixtureBinary,
  run: RunState,
  workspace: string,
  profile: string,
  home: string,
  temporary: string,
  baseUrl: string,
): Promise<{ evidence: RunEvidence; acp: AcpRunEvidence }> {
  const startedAt = performance.now();
  const child = Bun.spawn(
    [
      binary.path,
      "--mode",
      "acp",
      "--model",
      "fixture/gpt-6.2-astra",
      "--thinking",
      "off",
    ],
    {
      cwd: workspace,
      env: childEnv(profile, home, temporary, baseUrl, run.runId),
      stdin: "pipe",
      stdout: "pipe",
      stderr: "pipe",
    },
  ) as unknown as AcpChild;
  const client = new AcpClient(child);
  let primary: unknown;
  let closeResult: { exit: number; timedOut: boolean } | undefined;
  let sessionId = "";
  let modelOption: { currentValue: string | null; values: string[] } | undefined;
  const stopReasons: string[] = [];
  const switchValues: string[] = [];
  const currentValues: string[] = [];
  try {
    await client.request("initialize", {
      protocolVersion: 1,
      clientCapabilities: {
        fs: { readTextFile: false, writeTextFile: false },
        terminal: false,
        auth: { terminal: false },
      },
      clientInfo: { name: "gjc-superkit-host-check", version: "0.0.0" },
    }, 60_000);
    const created = await client.request<{ sessionId?: unknown; configOptions?: unknown }>(
      "session/new",
      { cwd: workspace, mcpServers: [], _meta: { gjc: { ephemeral: true } } },
      180_000,
    );
    if (typeof created?.sessionId !== "string" || created.sessionId.length === 0) {
      fail("acp-session", "ACP session/new did not return a live session id.");
    }
    sessionId = created.sessionId;
    modelOption = acpModelOption(created.configOptions);
    if (!modelOption || modelOption.values.length === 0) {
      fail("acp-model-option", "ACP session/new did not advertise a selectable live model.");
    }
    for (let turn = 0; turn < ACP_MODEL_SEQUENCE.length; turn += 1) {
      const selector = ACP_MODEL_SEQUENCE[turn] ?? "";
      const value = resolveAcpModelValue(modelOption!, selector);
      switchValues.push(value);
      const switched = await client.request<{ configOptions?: unknown }>(
        "session/set_config_option",
        { sessionId, configId: "model", value },
        60_000,
      );
      const switchedOption = acpModelOption(switched?.configOptions) ?? modelOption;
      const current = switchedOption.currentValue;
      if (!current || !modelMatches(current, selector)) {
        fail("acp-model-switch", `ACP did not apply the live model ${selector} on turn ${turn + 1}.`);
      }
      currentValues.push(current);
      client.beginTurn();
      const promptResult = await client.request<{ stopReason?: unknown }>(
        "session/prompt",
        { sessionId, prompt: [{ type: "text", text: ACP_PROMPTS[turn] ?? "ACP_TURN" }] },
        180_000,
      );
      const stopReason = promptResult?.stopReason;
      if (stopReason !== "end_turn") {
        fail("acp-prompt", `ACP prompt ${turn + 1} did not end normally.`, {
          stopReason: String(stopReason ?? "missing"),
        });
      }
      if (!client.turnText.includes(FINAL_TEXT)) {
        fail("acp-final-response", `ACP prompt ${turn + 1} did not deliver the fixture model response.`);
      }
      stopReasons.push(stopReason);
    }
    if (client.unsupportedRequests !== 0) {
      fail("acp-client-request", "The ACP lane required an unsupported client callback.", {
        requests: client.unsupportedRequests,
      });
    }
    await client.request("session/close", { sessionId }, 60_000);
  } catch (error) {
    primary = error;
    throw error;
  } finally {
    try {
      closeResult = await client.close();
    } catch (cleanupError) {
      if (primary !== undefined) {
        throw new AggregateError([primary, cleanupError], "ACP run and cleanup both failed.");
      }
      throw cleanupError;
    }
  }
  if (!closeResult || closeResult.timedOut) {
    fail("acp-close", "ACP process did not close after its input ended.");
  }
  return {
    evidence: {
      label: run.label,
      model: "live-acp-session",
      mode: run.mode,
      target: true,
      exit: closeResult.exit,
      stdoutBytes: client.stdoutBytes,
      stderrBytes: client.stderrBytes,
      timings: { ms: Math.round(performance.now() - startedAt) },
    },
    acp: {
      turns: stopReasons.length,
      stopReasons,
      switchValues,
      currentValues,
      liveModels: [],
      unsupportedAgentRequests: client.unsupportedRequests,
      sessionClosed: true,
      stderrBytes: client.stderrBytes,
      ms: Math.round(performance.now() - startedAt),
    },
  };
}

function extensionSource(stage: "before" | "after"): string {
  return `import { createHash } from "node:crypto";

const BASE = process.env.HOST_FIXTURE_OBSERVE_BASE;
const RUN_ID = process.env.HOST_FIXTURE_RUN_ID;
if (!BASE || !RUN_ID) throw new Error("fixture observation configuration is missing");
if (new URL(BASE).hostname !== "127.0.0.1") throw new Error("fixture observation must be loopback");

export default function activate(gjc) {
  if (${JSON.stringify(stage)} === "after") gjc.on("tool_result", async event => {
    const text = event.content.filter(part => part.type === "text").map(part => part.text).join("\\n");
    const response = await fetch(BASE + "/tool-observe", {
      method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(5000),
      body: JSON.stringify({ runId: RUN_ID, toolCallId: event.toolCallId, toolName: event.toolName, isError: event.isError,
        textHash: createHash("sha256").update(text).digest("hex"), hasExpectedText: text.includes(${JSON.stringify(SCRATCH_WRITE.trimEnd())}) }),
    });
    if (!response.ok) throw new Error("fixture tool observation was rejected");
  });
  gjc.on("before_agent_start", async (event, ctx) => {
    const blocks = Array.isArray(event.systemPrompt) ? event.systemPrompt.filter(block => typeof block === "string") : [];
    const metadata = ctx.sessionMetadata;
    const response = await fetch(BASE + "/observe", {
      method: "POST",
      headers: { "content-type": "application/json" },
      signal: AbortSignal.timeout(5000),
      body: JSON.stringify({
        runId: RUN_ID,
        stage: ${JSON.stringify(stage)},
        modelId: typeof ctx.model?.id === "string" ? ctx.model.id : null,
        modelName: typeof ctx.model?.name === "string" ? ctx.model.name : null,
        kind: metadata?.kind ?? null,
        taskDepth: Number.isInteger(metadata?.taskDepth) ? metadata.taskDepth : null,
        hasParentTaskPrefix: typeof metadata?.parentTaskPrefix === "string",
        hasCurrentAgentType: typeof metadata?.currentAgentType === "string",
        currentAgentType: typeof metadata?.currentAgentType === "string" ? metadata.currentAgentType : null,
        tools: ctx.getActiveTools(),
        hashes: blocks.map(block => createHash("sha256").update(block).digest("hex")),
        additions: blocks.filter(block => block.includes(${JSON.stringify(ADDITION_MARKER)})).length,
        version: typeof gjc.pi?.VERSION === "string" ? gjc.pi.VERSION : null,
      }),
    });
    if (!response.ok) throw new Error("fixture observation was rejected");
  });
}
`;
}

function observerPackage(stage: "before" | "after"): string {
  return JSON.stringify(
    {
      name: `gjc-fixture-observer-${stage}`,
      private: true,
      type: "module",
      gjc: { extensions: ["./index.ts"] },
    },
    null,
    2,
  );
}

async function copyFixtureSource(packageDir: string, repositoryRoot: string): Promise<void> {
  const files: Array<[string, string]> = [
    ["gjc/index.ts", "gjc/index.ts"],
    ["gjc/behavior.ts", "gjc/behavior.ts"],
    ["gjc/LICENSE", "LICENSE"],
  ];
  for (const [source, target] of files) {
    const destination = join(packageDir, target);
    await mkdir(join(destination, ".."), { recursive: true });
    await copyFile(join(repositoryRoot, source), destination);
  }
  // The released loader mirrors static `from` specifiers before TypeScript
  // erasure, including gpt-6.2.ts's type-only PresetOptions import from
  // ../../src/request/presets. Copy that relocated source at the identical
  // nested path plus its prompts/models source closure; no OMP entry, release
  // checker, provider workflow, network transport or auth module executes.
  const presetsSource = join(repositoryRoot, "src/request/presets.ts");
  const presetsTarget = join(packageDir, "src/request/presets.ts");
  await mkdir(join(presetsTarget, ".."), { recursive: true });
  await copyFile(presetsSource, presetsTarget);
  await cp(join(repositoryRoot, "prompts/models"), join(packageDir, "prompts/models"), { recursive: true });
  for (const relative of [
    "src/request/presets.ts",
    "prompts/models/gpt-6.2.ts",
    "prompts/models/shared-prompt.js",
    "prompts/models/catalog.js",
    "prompts/models/execution-tooling.js",
  ]) {
    await access(join(packageDir, relative));
  }
  // The obsolete root presets path must stay absent so a stale copy cannot
  // satisfy the relocated import and hide an incomplete closure.
  await assert.rejects(access(join(packageDir, "presets.ts")), { code: "ENOENT" });
}

async function installSuperkit(repositoryRoot: string, profile: string): Promise<void> {
  const packageDir = join(profile, "extensions/gjc-superkit");
  await mkdir(packageDir, { recursive: true });
  await copyFixtureSource(packageDir, repositoryRoot);
  // Copy the shipped manifest byte-for-byte so the loader test proves the
  // actual product gjc.extensions route rather than a synthetic expectation.
  await copyFile(join(repositoryRoot, "package.json"), join(packageDir, "package.json"));
  // The root OMP entry is declared but intentionally poisoned. A loader that
  // falls back to the root OMP manifest fails this extension instead of
  // silently applying the wrong package contract.
  await writeFile(join(packageDir, "index.ts"), 'throw new Error("OMP_ROOT_MUST_NOT_LOAD");\n');
}

async function installObserver(profile: string, name: string, stage: "before" | "after"): Promise<void> {
  const directory = join(profile, "extensions", name);
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, "package.json"), observerPackage(stage));
  await writeFile(join(directory, "index.ts"), extensionSource(stage));
}

function providerModelsYaml(baseUrl: string): string {
  const model = (id: string): string => `
      - id: ${id}
        name: ${id}
        reasoning: false
        input: [text]
        contextWindow: 131072
        maxTokens: 8192
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }`;
  return `providers:
  fixture:
    baseUrl: ${baseUrl}/v1
    apiKey: ${PROVIDER_KEY}
    api: openai-completions
    models:${model("gpt-6.2-astra")}${model("gpt-6.2-sol")}${model("gpt-5.4")}
`;
}

async function installProfile(profile: string, repositoryRoot: string, baseUrl: string): Promise<void> {
  await mkdir(join(profile, "extensions"), { recursive: true });
  await writeFile(join(profile, "models.yml"), providerModelsYaml(baseUrl));
  await writeFile(join(profile, "AGENTS.md"), `# Fixture user-global instructions\n\n${CUSTOM_MARKER}\n`);
  await writeFile(
    join(profile, "settings.json"),
    `${JSON.stringify(
      {
        modelRoles: { default: "fixture/gpt-6.2-astra", executor: "fixture/gpt-6.2-astra" },
        task: {
          agentModelOverrides: { executor: "fixture/gpt-6.2-astra" },
          isolation: { mode: "none" },
        },
      },
      null,
      2,
    )}\n`,
  );
  await installSuperkit(repositoryRoot, profile);
  await installObserver(profile, "00-fixture-before", "before");
  await installObserver(profile, "zz-fixture-after", "after");
}

function childEnv(profile: string, home: string, temporary: string, baseUrl: string, runId: string): Record<string, string> {
  return {
    PATH: "/usr/local/bin:/usr/bin:/bin",
    HOME: home,
    TMPDIR: temporary,
    GJC_CODING_AGENT_DIR: profile,
    USERPROFILE: home,
    XDG_CONFIG_HOME: join(home, ".config"),
    XDG_DATA_HOME: join(home, ".local/share"),
    XDG_STATE_HOME: join(home, ".local/state"),
    XDG_CACHE_HOME: join(home, ".cache"),
    GJC_MODEL_PRESET_REGISTRY_DISABLED: "1",
    GJC_UI_LANGUAGE: "en",
    HOST_FIXTURE_OBSERVE_BASE: baseUrl,
    HOST_FIXTURE_RUN_ID: runId,
    NO_COLOR: "1",
  };
}

async function runChild(
  binary: VerifiedFixtureBinary,
  run: RunState,
  workspace: string,
  profile: string,
  home: string,
  temporary: string,
  baseUrl: string,
): Promise<RunEvidence> {
  if (run.mode === "tool") await writeFile(run.scratchPath, SCRATCH_SENTINEL);
  const prompt =
    run.mode === "child"
      ? "Create one fixture task with agent executor and wait for it using subagent, then reply with exactly HOST_CHECK_FINAL."
      : run.mode === "tool"
        ? "Use write then read on the fixture scratch file, then reply with exactly HOST_CHECK_FINAL."
        : "Reply with exactly HOST_CHECK_FINAL.";
  const startedAt = performance.now();
  const child = Bun.spawn(
    [
      binary.path,
      "--model",
      run.model,
      "--thinking",
      "off",
      "--print",
      "--no-session",
      "--no-mcp",
      "--no-lsp",
      "--no-title",
      "--tools",
      "read,write,task,subagent",
      "--append-system-prompt",
      CUSTOM_MARKER,
      prompt,
    ],
    {
      cwd: workspace,
      env: childEnv(profile, home, temporary, baseUrl, run.runId),
      stdin: "ignore",
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  let timedOut = false;
  const timeoutMs = run.mode === "child" ? CHILD_RUN_TIMEOUT_MS : STANDARD_RUN_TIMEOUT_MS;
  const timer = setTimeout(() => {
    timedOut = true;
    child.kill();
  }, timeoutMs);
  let stdout = "";
  let stderr = "";
  let exit = -1;
  try {
    [stdout, stderr, exit] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
  } finally {
    clearTimeout(timer);
  }
  const durationMs = Math.round(performance.now() - startedAt);
  const diagnostics = `${stdout}\n${stderr}`;
  const refusal = /GJC Astra\/Sol extension left this turn unchanged \(([a-z-]+)\)/.exec(diagnostics);
  if (refusal) fail("extension-contract", "The native extension refused the fixture contract.", { reason: refusal[1]! });
  if (/Cannot find module|Could not resolve|ModuleNotFound/i.test(diagnostics)) {
    fail("extension-import", "A fixture extension import could not be resolved.", {
      modelSource: diagnostics.includes("gpt-6.2"),
      sharedSource: diagnostics.includes("shared-prompt"),
      executionSource: diagnostics.includes("execution-tooling"),
      matcherSource: diagnostics.includes("model-matchers"),
    });
  }
  if (/OMP_ROOT_MUST_NOT_LOAD/.test(diagnostics)) fail("extension-package-route", "The host imported the poisoned OMP entry point.");
  if (timedOut) {
    fail("child-timeout", `${run.label} exceeded ${timeoutMs}ms.`, { exit, stdoutBytes: stdout.length, stderrBytes: stderr.length });
  }
  if (exit !== 0) {
    fail("child-exit", `${run.label} exited ${exit}.`, { exit, stdoutBytes: stdout.length, stderrBytes: stderr.length });
  }
  if (!stdout.includes(FINAL_TEXT)) {
    fail("child-output", `${run.label} did not return the fixture final marker.`, {
      exit,
      stdoutBytes: stdout.length,
      stderrBytes: stderr.length,
    });
  }
  if (run.mode === "tool") {
    const written = await readFile(run.scratchPath, "utf8");
    if (written !== SCRATCH_WRITE) {
      fail("tool-result", `${run.label} did not execute the write tool against the scratch file.`, {
        scratchBytes: written.length,
      });
    }
  }
  return {
    label: run.label,
    model: run.model,
    mode: run.mode,
    target: run.target,
    exit,
    stdoutBytes: stdout.length,
    stderrBytes: stderr.length,
    timings: { ms: durationMs },
  };
}

function observationsFor(
  observations: readonly Observation[],
  runId: string,
  kind: string,
): Observation[] {
  return observations.filter(observation => observation.runId === runId && observation.kind === kind);
}

export function validateObservations(
  run: RunState,
  observations: readonly Observation[],
  captures: readonly WireCapture[],
  hostVersion: string,
): {
  kinds: string[];
  baselineBlocks: Record<string, number>;
  additions: Record<string, number>;
  pairs: Record<string, number>;
} {
  const kinds = [...new Set(observations.map(observation => observation.kind ?? "unknown"))].sort();
  const baselineBlocks: Record<string, number> = {};
  const additions: Record<string, number> = {};
  const pairs: Record<string, number> = {};
  for (const kind of kinds) {
    if (kind === "unknown") fail("observation-metadata", `${run.label} reported unknown session metadata.`);
    const group = observationsFor(observations, run.runId, kind);
    const expectedForKind = kind === "main" && run.expectedMarkers ? run.expectedMarkers : [run.target ? 1 : 0];
    if (group.length !== expectedForKind.length * 2) {
      fail("observation-count", `${run.label}/${kind} did not produce one ordered before/after pair per turn.`, {
        observations: group.length,
        turns: expectedForKind.length,
        childToolNames: captures.find(capture => capture.role === "child")?.toolNames.join(",") ?? "none",
      });
    }
    pairs[kind] = expectedForKind.length;
    for (const observation of group) {
      if (observation.version !== hostVersion) {
        fail("observation-version", `${run.label}/${kind} observed an unexpected extension host version.`);
      }
      if (typeof observation.modelId !== "string" || observation.modelId.length === 0) {
        fail("observation-model", `${run.label}/${kind} had no genuine live model.`);
      }
      if (observation.tools.length === 0 || !observation.tools.every(tool => typeof tool === "string")) {
        fail("observation-tools", `${run.label}/${kind} had no genuine active-tool view.`);
      }
    }
    let totalAdditions = 0;
    for (let index = 0; index < expectedForKind.length; index += 1) {
      const before = group[index * 2];
      const after = group[index * 2 + 1];
      if (!before || !after || before.stage !== "before" || after.stage !== "after") {
        fail("observation-order", `${run.label}/${kind} did not run the ordered before/after observers for turn ${index + 1}.`);
      }
      if (baselineBlocks[kind] === undefined) baselineBlocks[kind] = before.hashes.length;
      if (before.hashes.length === 0) fail("observation-baseline", `${run.label}/${kind} had no host system blocks.`);
      if (before.additions !== 0) {
        fail("observation-before", `${run.label}/${kind} was already additive before turn ${index + 1}.`);
      }
      const expected = expectedForKind[index] ?? 0;
      totalAdditions += expected;
      if (after.additions !== expected) {
        fail("observation-after", `${run.label}/${kind} additive block count was not ${expected} on turn ${index + 1}.`, {
          additions: after.additions,
          expected,
          turn: index + 1,
          wireAdditions: captures[0]?.additionCount ?? -1,
          liveModel: before.modelId ?? "unknown",
          taskDepth: before.taskDepth ?? -1,
          parentPrefixPresent: before.hasParentTaskPrefix,
          agentTypePresent: before.hasCurrentAgentType,
        });
      }
      const expectedLength = before.hashes.length + expected;
      if (after.hashes.length !== expectedLength) {
        fail("observation-mutation", `${run.label}/${kind} changed host blocks instead of appending once on turn ${index + 1}.`, {
          beforeBlocks: before.hashes.length,
          afterBlocks: after.hashes.length,
          turn: index + 1,
        });
      }
      if (JSON.stringify(after.hashes.slice(0, before.hashes.length)) !== JSON.stringify(before.hashes)) {
        fail("observation-mutation", `${run.label}/${kind} mutated an incoming host block on turn ${index + 1}.`);
      }
      if (JSON.stringify(after.tools) !== JSON.stringify(before.tools)) {
        fail("observation-tools", `${run.label}/${kind} observed a changed active-tool list on turn ${index + 1}.`);
      }
      if (kind === "main") {
        for (const observation of [before, after]) {
          if (observation.taskDepth !== 0 || observation.hasParentTaskPrefix || observation.hasCurrentAgentType) {
            fail("observation-metadata", `${run.label}/main did not report genuine main metadata on turn ${index + 1}.`);
          }
        }
      }
      if (kind === "sub") {
        for (const observation of [before, after]) {
          if (observation.taskDepth === null || observation.taskDepth < 1) {
            fail("observation-metadata", `${run.label}/sub did not report a genuine child task depth on turn ${index + 1}.`);
          }
          if (observation.currentAgentType !== "executor") {
            fail("observation-metadata", `${run.label}/sub did not report the actual executor agent type on turn ${index + 1}.`);
          }
        }
      }
    }
    additions[kind] = totalAdditions;
  }
  if (run.mode === "child") {
    if (!kinds.includes("main") || !kinds.includes("sub")) {
      fail("child-coverage", `${run.label} did not produce both main and sub extension metadata.`, {
        kinds: kinds.join(","),
      });
    }
  } else if (kinds.length !== 1 || kinds[0] !== "main") {
    fail("observation-metadata", `${run.label} was expected to observe only the main session.`);
  }
  return { kinds, baselineBlocks, additions, pairs };
}

export function validateWire(run: RunState, captures: readonly WireCapture[]): {
  mainRequests: number;
  childRequests: number;
  markerCounts: number[];
  completeGuidance: boolean[];
  toolNames: string[];
  childFinalSeenInParent: boolean;
} {
  if (captures.length === 0) fail("wire-missing", `${run.label} never reached the fixture provider.`);
  for (const capture of captures) {
    if (!capture.pathSuffix.endsWith("/chat/completions")) {
      fail("wire-path", `${run.label} used an unexpected provider endpoint.`, { endpoint: capture.pathSuffix });
    }
    if (!capture.stream) fail("wire-stream", `${run.label} did not use streaming completions.`);
    if (capture.malformedAddition) fail("wire-addition", `${run.label} produced an unterminated additive block.`);
    if (capture.toolNames.length === 0) fail("wire-tools", `${run.label}/${capture.role} exposed no tools.`);
    const expectedMarker = run.target ? 1 : 0;
    if (capture.additionCount !== expectedMarker || capture.closingCount !== expectedMarker) {
      fail("wire-marker", `${run.label}/${capture.role} did not contain exactly ${expectedMarker} additive block(s).`, {
        additions: capture.additionCount,
        closings: capture.closingCount,
      });
    }
    if (run.target && !capture.completeGuidance) {
      fail("wire-guidance", `${run.label}/${capture.role} did not carry the complete expected behavior block.`);
    }
    if (capture.role === "main") {
      if (!capture.hasHostMarker) fail("wire-host", `${run.label} lost the native host system block.`);
      if (!capture.hasProjectMarker) fail("wire-project", `${run.label} lost the project context marker.`);
      if (capture.customMarkerCount < 2) {
        fail("wire-custom", `${run.label} did not preserve both user-global instructions and append-system-prompt markers.`);
      }
    }
  }
  const main = captures.filter(capture => capture.role === "main");
  const child = captures.filter(capture => capture.role === "child");
  if (run.mode === "tool") {
    if (main.length !== 3) fail("wire-tool-turns", `${run.label} did not run three provider turns.`, { turns: main.length });
    if (main.map(capture => capture.toolResultCount).join(",") !== "0,1,2") {
      fail("wire-tool-turns", `${run.label} did not observe write then read tool results.`);
    }
    const written = [...run.issuedToolCalls].join(",");
    if (written !== "write,read") fail("wire-tool-calls", `${run.label} did not issue write then read.`);
    if (!main[1]?.writeResultVerified || !main[2]?.writeResultVerified || !main[2]?.readResultVerified) {
      fail("wire-tool-result", `${run.label} did not receive successful correlated write/read results with the expected file content.`);
    }
  }
  if (run.mode === "child") {
    if (main.length !== 3) fail("wire-child-turns", `${run.label} main lane did not run task then await then final.`, { turns: main.length });
    if (child.length === 0) fail("wire-child", `${run.label} produced no real child provider request.`);
    if (!run.taskIdFound) fail("wire-child", `${run.label} could not observe the actual returned task id.`);
    if (!run.childFinalSeenInParent) fail("wire-child", `${run.label} did not receive the child result into the parent.`);
    if (run.issuedToolCalls.join(",") !== "task,subagent") {
      fail("wire-child-calls", `${run.label} did not issue task then subagent.`);
    }
    if (!child.every(capture => capture.userHasChildAssignment)) {
      fail("wire-child", `${run.label} child request did not carry the assignment.`);
    }
  }
  if (run.mode === "final" && main.length !== 1) {
    fail("wire-final", `${run.label} did not complete in one provider turn.`, { turns: main.length });
  }
  return {
    mainRequests: main.length,
    childRequests: child.length,
    markerCounts: captures.map(capture => capture.additionCount),
    completeGuidance: captures.map(capture => capture.completeGuidance),
    toolNames: main[0]?.toolNames ?? [],
    childFinalSeenInParent: run.childFinalSeenInParent,
  };
}

function validateAcpWire(run: RunState, captures: readonly WireCapture[]): {
  mainRequests: number;
  markerCounts: number[];
  completeGuidance: boolean[];
  toolNames: string[];
  liveModels: string[];
} {
  const expectedMarkers = run.expectedMarkers ?? ACP_EXPECTED_MARKERS;
  if (captures.length !== ACP_MODEL_SEQUENCE.length) {
    fail("acp-wire-count", `${run.label} did not produce one provider turn per ACP prompt.`, {
      requests: captures.length,
      expected: ACP_MODEL_SEQUENCE.length,
    });
  }
  for (let index = 0; index < captures.length; index += 1) {
    const capture = captures[index];
    const selector = ACP_MODEL_SEQUENCE[index] ?? "";
    if (!capture) fail("acp-wire-count", `${run.label} lost ACP provider turn ${index + 1}.`);
    if (capture.role !== "main") fail("acp-wire-role", `${run.label} produced an unexpected child provider request.`);
    if (!capture.pathSuffix.endsWith("/chat/completions")) {
      fail("acp-wire-path", `${run.label} used an unexpected provider endpoint.`, { endpoint: capture.pathSuffix });
    }
    if (!capture.stream) fail("acp-wire-stream", `${run.label} did not use streaming completions.`);
    if (capture.malformedAddition) fail("acp-wire-addition", `${run.label} produced an unterminated additive block.`);
    if (!modelMatches(capture.model, selector)) {
      fail("acp-wire-model", `${run.label} did not use the live-switched model on turn ${index + 1}.`, {
        turn: index + 1,
        model: capture.model,
      });
    }
    const expectedMarker = expectedMarkers[index] ?? 0;
    if (capture.additionCount !== expectedMarker || capture.closingCount !== expectedMarker) {
      fail("acp-wire-marker", `${run.label} turn ${index + 1} did not contain exactly ${expectedMarker} additive block(s).`, {
        additions: capture.additionCount,
        closings: capture.closingCount,
        turn: index + 1,
      });
    }
    if (expectedMarker === 1 && !capture.completeGuidance) {
      fail("acp-wire-guidance", `${run.label} turn ${index + 1} did not carry the complete expected behavior block.`);
    }
    if (!capture.hasHostMarker) fail("acp-wire-host", `${run.label} turn ${index + 1} lost the native host system block.`);
    if (!capture.hasProjectMarker) fail("acp-wire-project", `${run.label} turn ${index + 1} lost the project context marker.`);
    if (capture.customMarkerCount < 1) {
      fail("acp-wire-custom", `${run.label} turn ${index + 1} lost the synthetic user-global instruction marker.`);
    }
    if (capture.toolNames.length === 0) fail("acp-wire-tools", `${run.label} turn ${index + 1} exposed no tools.`);
  }
  if (new Set(captures.map(capture => capture.toolNames.join(","))).size !== 1) {
    fail("acp-wire-tools", "ACP tool names changed across live model switches.");
  }
  if (new Set(captures.map(capture => capture.baselineHash)).size !== 1) {
    fail("acp-wire-baseline", "ACP live turns sent different baseline host/project/custom blocks.");
  }
  return {
    mainRequests: captures.length,
    markerCounts: captures.map(capture => capture.additionCount),
    completeGuidance: captures.map(capture => capture.completeGuidance),
    toolNames: captures[0]?.toolNames ?? [],
    liveModels: captures.map(capture => capture.model),
  };
}

export function parseHostCheckArgs(args: readonly string[]): { binary?: string } {
  if (args.length === 0) return {};
  if (args.length !== 2 || args[0] !== "--binary") {
    fail("arguments", "Usage: bun gjc/host-check.ts [--binary /absolute/path]");
  }
  const binary = args[1]!;
  assertLocalBinaryPath(binary);
  return { binary };
}

async function main(): Promise<void> {
  const options = parseHostCheckArgs(process.argv.slice(2));
  const binary = options.binary === undefined ? await verifyFixtureBinary() : await verifyLocalBinary(options.binary);
  const gjcVersion = binary.version.slice("gjc/".length);
  await ensureFixtureRoot({ create: false });
  const repositoryRoot = join(import.meta.dir, "..");
  const root = await mkdtemp(join(fixtureRoot(), "host-check-"));
  const provider = new FixtureProvider();
  try {
    const profile = join(root, "profile");
    const home = join(root, "home");
    const workspace = join(root, "workspace");
    const temporary = join(root, "tmp");
    await mkdir(profile, { recursive: true, mode: 0o700 });
    await mkdir(home, { recursive: true, mode: 0o700 });
    await mkdir(join(home, ".config"), { recursive: true, mode: 0o700 });
    await mkdir(join(home, ".local/share"), { recursive: true, mode: 0o700 });
    await mkdir(join(home, ".local/state"), { recursive: true, mode: 0o700 });
    await mkdir(join(home, ".cache"), { recursive: true, mode: 0o700 });
    await mkdir(workspace, { recursive: true, mode: 0o700 });
    await mkdir(temporary, { recursive: true, mode: 0o700 });
    // A nested repository fences native project discovery from this lane's
    // real repository/configuration while keeping every test path in the lane.
    const init = Bun.spawn(["git", "-c", "core.hooksPath=/dev/null", "init", "--quiet", workspace], {
      cwd: root,
      env: { PATH: "/usr/local/bin:/usr/bin:/bin", HOME: home, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" },
      stdout: "pipe",
      stderr: "pipe",
    });
    const [, , initExit] = await Promise.all([new Response(init.stdout).text(), new Response(init.stderr).text(), init.exited]);
    if (initExit !== 0) fail("workspace-isolation", "Could not initialize the synthetic project discovery boundary.");
    await mkdir(join(workspace, ".gjc"), { recursive: true, mode: 0o700 });
    await writeFile(join(workspace, ".gjc/AGENTS.md"), `# Fixture project rule\n\n${PROJECT_MARKER}\n`);
    const scratchPath = join(workspace, "scratch.txt");
    await writeFile(scratchPath, SCRATCH_SENTINEL);
    provider.start();
    const runs: RunState[] = [
      {
        label: "target-astra",
        runId: randomUUID(),
        model: "fixture/gpt-6.2-astra",
        mode: "tool",
        target: true,
        scratchPath,
        started: false,
        mainRequests: 0,
        childRequests: 0,
        taskId: null,
        taskIdFound: false,
        childFinalSeenInParent: false,
        issuedToolCalls: [],
      },
      {
        label: "non-target-baseline",
        runId: randomUUID(),
        model: "fixture/gpt-5.4",
        mode: "final",
        target: false,
        scratchPath,
        started: false,
        mainRequests: 0,
        childRequests: 0,
        taskId: null,
        taskIdFound: false,
        childFinalSeenInParent: false,
        issuedToolCalls: [],
      },
      {
        label: "target-sol",
        runId: randomUUID(),
        model: "fixture/gpt-6.2-sol",
        mode: "tool",
        target: true,
        scratchPath,
        started: false,
        mainRequests: 0,
        childRequests: 0,
        taskId: null,
        taskIdFound: false,
        childFinalSeenInParent: false,
        issuedToolCalls: [],
      },
      {
        label: "task-child",
        runId: randomUUID(),
        model: "fixture/gpt-6.2-astra",
        mode: "child",
        target: true,
        scratchPath,
        started: false,
        mainRequests: 0,
        childRequests: 0,
        taskId: null,
        taskIdFound: false,
        childFinalSeenInParent: false,
        issuedToolCalls: [],
      },
      {
        label: "acp-live-switch",
        runId: randomUUID(),
        model: "fixture/gpt-6.2-astra",
        mode: "acp",
        target: true,
        scratchPath,
        started: false,
        mainRequests: 0,
        childRequests: 0,
        taskId: null,
        taskIdFound: false,
        childFinalSeenInParent: false,
        issuedToolCalls: [],
        expectedMarkers: ACP_EXPECTED_MARKERS,
      },
    ];
    const evidence: RunEvidence[] = [];
    let acpEvidence: AcpRunEvidence | undefined;
    await installProfile(profile, repositoryRoot, provider.baseUrl);
    for (const run of runs) {
      provider.begin(run);
      try {
        if (run.mode === "acp") {
          const result = await runAcp(binary, run, workspace, profile, home, temporary, provider.baseUrl);
          evidence.push(result.evidence);
          acpEvidence = result.acp;
        } else {
          evidence.push(await runChild(binary, run, workspace, profile, home, temporary, provider.baseUrl));
        }
      } finally {
        provider.end(run);
      }
    }
    const observationsByRun = new Map<string, Observation[]>();
    for (const observation of provider.observations) {
      const list = observationsByRun.get(observation.runId) ?? [];
      list.push(observation);
      observationsByRun.set(observation.runId, list);
    }
    const wireByRun = new Map<string, WireCapture[]>();
    for (const capture of provider.requests) {
      const list = wireByRun.get(capture.runId) ?? [];
      list.push(capture);
      wireByRun.set(capture.runId, list);
    }

    const runSummaries = runs.map(run => {
      const observations = observationsByRun.get(run.runId) ?? [];
      const captures = wireByRun.get(run.runId) ?? [];
      const observationSummary = validateObservations(run, observations, captures, gjcVersion);
      if (run.mode === "acp") {
        const wireSummary = validateAcpWire(run, captures);
        if (acpEvidence) acpEvidence.liveModels = wireSummary.liveModels;
        return {
          label: run.label,
          model: run.model,
          target: run.target,
          mode: run.mode,
          requests: wireSummary.mainRequests,
          liveModels: wireSummary.liveModels,
          markerCounts: wireSummary.markerCounts,
          completeGuidance: wireSummary.completeGuidance,
          activeTools: wireSummary.toolNames,
          sessionKinds: observationSummary.kinds,
          baselineBlocks: observationSummary.baselineBlocks,
          additions: observationSummary.additions,
          turns: observationSummary.pairs.main ?? 0,
        };
      }
      const wireSummary = validateWire(run, captures);
      return {
        label: run.label,
        model: run.model,
        target: run.target,
        mode: run.mode,
        requests: wireSummary.mainRequests,
        childRequests: wireSummary.childRequests,
        markerCounts: wireSummary.markerCounts,
        completeGuidance: wireSummary.completeGuidance,
        activeTools: wireSummary.toolNames,
        sessionKinds: observationSummary.kinds,
        baselineBlocks: observationSummary.baselineBlocks,
        additions: observationSummary.additions,
        turns: observationSummary.pairs.main ?? 0,
        childFinalSeenInParent: wireSummary.childFinalSeenInParent,
      };
    });

    const mainCaptures = runs
      .filter(run => run.mode === "tool" || run.mode === "final")
      .map(run => (wireByRun.get(run.runId) ?? []).find(capture => capture.role === "main"))
      .filter((capture): capture is WireCapture => capture !== undefined);
    if (mainCaptures.length !== 3) fail("wire-baseline", "Could not compare all three main provider baselines.");
    const baselineHashes = new Set(mainCaptures.map(capture => capture.baselineHash));
    if (baselineHashes.size !== 1) {
      fail("wire-baseline", "Target and non-target runs sent different baseline host/project/custom blocks.");
    }
    const stableToolNames = new Set(mainCaptures.map(capture => capture.toolNames.join(",")));
    if (stableToolNames.size !== 1) fail("wire-tools", "Tool names changed between target and non-target runs.");
    const canonicalTools = mainCaptures[0]?.toolNames ?? [];
    for (const required of ["read", "write", "task", "subagent"]) {
      if (!canonicalTools.includes(required)) fail("wire-tools", `Required native tool ${required} was not active.`);
    }

    console.log(
      JSON.stringify(
        {
          ok: true,
          gjcVersion,
          platform: `${process.platform}-${process.arch}`,
          binary: {
            selection: binary.selection,
            path: binary.selection === "local" ? binary.path : relativeFixturePath(binary.path),
            sha256: binary.sha256,
            bytes: binary.size,
            version: binary.version,
          },
          autoload: {
            packageManifest: true,
            ompRootSuppressed: true,
            beforeAfterOrdered: true,
            nativeHostVersionMatched: true,
          },
          runs: runSummaries,
          acp: acpEvidence ?? null,
          wire: {
            printBaselineStableAcrossTargetAndNonTarget: true,
            targetGuidanceExactlyOnce: true,
            nonTargetUnchanged: true,
            toolNamesStable: true,
            hostProjectCustomPreserved: true,
            realToolRoundTrip: true,
            completeGuidance: true,
            realTaskChildCompletion: true,
            liveAcpModelSwitches: true,
            liveAcpTurns: acpEvidence?.turns ?? 0,
          },
          commands: runs.map(run => ({
            label: run.label,
            args:
              run.mode === "acp"
                ? [
                    "--mode",
                    "acp",
                    "--model",
                    "fixture/gpt-6.2-astra",
                    "--thinking",
                    "off",
                  ]
                : [
                    "--model",
                    run.model,
                    "--thinking",
                    "off",
                    "--print",
                    "--no-session",
                    "--no-mcp",
                    "--no-lsp",
                    "--no-title",
                    "--tools",
                    "read,write,task,subagent",
                    "--append-system-prompt",
                    CUSTOM_MARKER,
                  ],
          })),
          limits: [
            "Same-process live switching is proven through the ordinary --mode acp control plane (newline JSON-RPC), not the retired --mode rpc. The scripted loopback provider proves a local model per turn, not a paid provider.",
            "SDK-backed ACP rejects --no-mcp/--no-lsp/--no-title/--tools/--append-system-prompt. ACP uses native default tools with the isolated fixture profile; the synthetic custom marker is supplied through the supported user-global profile AGENTS.md instruction path.",
            "The task child is proven through ordinary CLI print; interactive TUI rendering and keyboard behavior are not covered.",
            "The scripted loopback provider proves host integration, not model obedience or output quality.",
          ],
          evidence: evidence.map(item => ({
            label: item.label,
            exit: item.exit,
            stdoutBytes: item.stdoutBytes,
            stderrBytes: item.stderrBytes,
            ms: item.timings.ms,
          })),
        },
        null,
        2,
      ),
    );
  } finally {
    provider.stop();
    await rm(root, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  main().catch(error => {
    // Keep the decisive public operation site without echoing an arbitrary
    // subprocess/provider error, stack, prompt, profile path or environment.
    const site = error instanceof Error ? /host-check\.ts:(\d+):(\d+)/.exec(error.stack ?? "") : null;
    const code = typeof error?.code === "string" && /^(?:E[A-Z]+|ERR_[A-Z_]+)$/.test(error.code) ? error.code : null;
    const failure =
      error instanceof HostCheckFailure
        ? { stage: error.stage, error: error.message, ...error.details }
        : { stage: "host-check", error: "Unexpected host-check failure.", code, sourceLine: site ? Number(site[1]) : null };
    console.error(JSON.stringify({ ok: false, ...failure }));
    process.exitCode = 1;
  });
}
