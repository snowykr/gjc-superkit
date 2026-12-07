import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { ADDITION_MARKER, buildBehavior } from "./behavior.ts";
import { parseHostCheckArgs, summarizeWire, validateObservations, validateWire } from "./host-check.ts";

// Synthetic provider wire only: no real host text, profile, credential, or binary.
const RUN_ID = "fixture-run";
const MODEL = "fixture/gpt-6.2-astra";
const HOST_MARKER = "<gajae-code-system-prompt>";
const PROJECT_MARKER = "HOST_FIXTURE_PROJECT_MARKER_DO_NOT_TAMPER";
const CUSTOM_MARKER = "HOST_FIXTURE_CUSTOM_PROMPT_PRESERVED";
const CLOSE_MARKER = "</omp-superkit-gjc-astra-sol-additive-v1>";
const CHILD_ASSIGNMENT = "HOST_FIXTURE_CHILD_ASSIGNMENT";
const SCRATCH_WRITE = "HOST_CHECK_TOOL_WRITE_OK\n";
const TOOL_NAMES = ["read", "write", "task", "subagent", "ask", "todo_write"] as const;
const TOOL_SCHEMA = TOOL_NAMES.map(name => ({ type: "function", function: { name } }));

type Run = Parameters<typeof summarizeWire>[0];
type WireBody = Parameters<typeof summarizeWire>[1];
type Observation = Parameters<typeof summarizeWire>[5][number];
type ToolObservation = NonNullable<Parameters<typeof summarizeWire>[6]>[number];
type WireCapture = ReturnType<typeof summarizeWire>;
type ToolResult = { id: string; content?: string };

function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

function makeRun(overrides: Partial<Run> = {}): Run {
  return {
    label: "fixture",
    runId: RUN_ID,
    model: MODEL,
    mode: "tool",
    target: true,
    scratchPath: "/fixture/scratch.txt",
    started: true,
    mainRequests: 0,
    childRequests: 0,
    taskId: null,
    taskIdFound: false,
    childFinalSeenInParent: false,
    issuedToolCalls: ["write", "read"],
    ...overrides,
  };
}

function makeObservation(kind: "main" | "sub", overrides: Partial<Observation> = {}): Observation {
  const subagent = kind === "sub";
  return {
    runId: RUN_ID,
    stage: "after",
    modelId: MODEL,
    modelName: "fixture-model",
    kind,
    taskDepth: subagent ? 1 : 0,
    hasParentTaskPrefix: subagent,
    hasCurrentAgentType: subagent,
    currentAgentType: subagent ? "executor" : null,
    tools: [...TOOL_NAMES],
    hashes: [sha256(buildBehavior(subagent, TOOL_NAMES))],
    additions: 1,
    version: "0.22.3",
    ...overrides,
  };
}

function baselineSystem(): string {
  return [HOST_MARKER, PROJECT_MARKER, CUSTOM_MARKER, CUSTOM_MARKER].join("\n");
}

function bodyWith(options: {
  system?: string;
  developer?: string;
  user?: string;
  toolResults?: readonly ToolResult[];
} = {}): WireBody {
  const messages: Array<Record<string, unknown>> = [
    { role: "system", content: options.system ?? baselineSystem() },
  ];
  if (options.developer !== undefined) messages.push({ role: "developer", content: options.developer });
  messages.push({ role: "user", content: options.user ?? "fixture user prompt" });
  for (const result of options.toolResults ?? []) {
    messages.push({ role: "tool", tool_call_id: result.id, content: result.content ?? "" });
  }
  return { model: MODEL, stream: true, messages, tools: TOOL_SCHEMA };
}

function writeResult(content = SCRATCH_WRITE): ToolResult {
  return { id: `${RUN_ID}-write`, content };
}

function readResult(content = SCRATCH_WRITE): ToolResult {
  return { id: `${RUN_ID}-read`, content };
}

function toolObservation(toolName: "write" | "read", overrides: Partial<ToolObservation> = {}): ToolObservation {
  return {
    runId: RUN_ID,
    toolCallId: `${RUN_ID}-${toolName}`,
    toolName,
    isError: false,
    textHash: sha256(SCRATCH_WRITE),
    hasExpectedText: true,
    ...overrides,
  };
}

function summarize(options: {
  run?: Run;
  role?: "main" | "child";
  body?: WireBody;
  userText?: string;
  observations?: readonly Observation[];
  toolObservations?: readonly ToolObservation[];
} = {}): WireCapture {
  const run = options.run ?? makeRun();
  const role = options.role ?? "main";
  return summarizeWire(
    run,
    options.body ?? bodyWith(),
    role,
    "/v1/chat/completions",
    options.userText ?? "fixture user prompt",
    options.observations ?? [makeObservation(role === "child" ? "sub" : "main")],
    options.toolObservations ?? [],
  );
}

function rejectionStage(run: Run, captures: readonly WireCapture[]): string {
  try {
    validateWire(run, captures);
  } catch (error) {
    const stage = (error as { stage?: unknown }).stage;
    return typeof stage === "string" ? stage : "unknown";
  }
  throw new Error("validateWire accepted invalid captures");
}

const MAIN_EXPECTED = buildBehavior(false, TOOL_NAMES);
const SUB_EXPECTED = buildBehavior(true, TOOL_NAMES);
const MAIN_OBSERVATION = makeObservation("main");
const OLDER_MAIN_OBSERVATION = makeObservation("main", {
  tools: [],
  hashes: [sha256(buildBehavior(false, []))],
});

describe("host binary selection", () => {
  test("only an explicit absolute binary option overrides the pinned default", () => {
    expect(parseHostCheckArgs([])).toEqual({});
    expect(parseHostCheckArgs(["--binary", "/local/GJC binary"])).toEqual({ binary: "/local/GJC binary" });
  });

  test("malformed arguments cannot silently fall back to the pinned binary", () => {
    const cases = [
      ["--binary"],
      ["--binary="],
      ["--binary=/local/gjc"],
      ["--unknown", "/local/gjc"],
      ["/local/gjc"],
      ["--binary", ""],
      ["--binary", "./gjc"],
      ["--binary", "--help"],
      ["--binary", "/local/gjc\0"],
      ["--binary", "/local/gjc\n"],
      ["--binary", "/local/gjc\r"],
      ["--binary", "/local/gjc", "extra"],
      ["--binary", "/local/gjc", "--binary", "/other/gjc"],
    ];
    for (const args of cases) expect(() => parseHostCheckArgs(args), JSON.stringify(args)).toThrow();
  });

  test("main and child observations must match the selected binary's probed version", () => {
    const run = makeRun({ mode: "child" });
    for (const version of ["0.22.3", "0.22.4", "1.0.0-rc.1"]) {
      const observations = (["main", "sub"] as const).flatMap(kind => [
        makeObservation(kind, { stage: "before", hashes: ["baseline"], additions: 0, version }),
        makeObservation(kind, { hashes: ["baseline", "addition"], version }),
      ]);
      expect(() => validateObservations(run, observations, [], version)).not.toThrow();
      for (let index = 0; index < observations.length; index += 1) {
        const mismatched = observations.map((observation, candidate) => candidate === index
          ? { ...observation, version: "0.0.0" }
          : observation);
        expect(() => validateObservations(run, mismatched, [], version)).toThrow("unexpected extension host version");
      }
      expect(() => validateObservations(run, observations, [], "0.0.0")).toThrow("unexpected extension host version");
    }
  });
});

describe("summarizeWire measures the received wire", () => {
  test("exact main wire correlates real write/read results and passes the real validator", () => {
    const run = makeRun();
    const observations = [OLDER_MAIN_OBSERVATION, MAIN_OBSERVATION];
    const toolObservations = [toolObservation("write"), toolObservation("read")];
    const bodies = [
      bodyWith({ system: `${baselineSystem()}\n\n${MAIN_EXPECTED}` }),
      bodyWith({ system: `${baselineSystem()}\n\n${MAIN_EXPECTED}`, toolResults: [writeResult()] }),
      bodyWith({ system: `${baselineSystem()}\n\n${MAIN_EXPECTED}`, toolResults: [writeResult(), readResult()] }),
    ];
    const captures = bodies.map(body => summarize({ run, body, observations, toolObservations }));

    expect(captures.map(capture => capture.toolResultCount)).toEqual([0, 1, 2]);
    expect(captures.every(capture => capture.completeGuidance)).toBe(true);
    expect(captures[1]?.writeResultVerified).toBe(true);
    expect(captures[2]?.writeResultVerified).toBe(true);
    expect(captures[2]?.readResultVerified).toBe(true);
    expect(() => validateWire(run, captures)).not.toThrow();
  });

  test("exact sub wire uses the developer marked block and passes the real validator", () => {
    const run = makeRun({
      mode: "child",
      issuedToolCalls: ["task", "subagent"],
      taskIdFound: true,
      childFinalSeenInParent: true,
    });
    const observations = [MAIN_OBSERVATION, makeObservation("sub")];
    const main = bodyWith({ system: `${baselineSystem()}\n\n${MAIN_EXPECTED}` });
    const child = bodyWith({
      developer: SUB_EXPECTED,
      user: `Task ${CHILD_ASSIGNMENT}`,
    });
    const captures = [
      summarize({ run, body: main, observations }),
      summarize({ run, body: main, observations }),
      summarize({ run, body: main, observations }),
      summarize({
        run,
        role: "child",
        body: child,
        userText: `Task ${CHILD_ASSIGNMENT}`,
        observations,
      }),
    ];

    expect(captures[3]?.completeGuidance).toBe(true);
    expect(captures[3]?.userHasChildAssignment).toBe(true);
    expect(() => validateWire(run, captures)).not.toThrow();
  });

  test("a non-target run stays valid without an addition", () => {
    const run = makeRun({ mode: "final", target: false });
    const capture = summarize({ run, body: bodyWith(), observations: [MAIN_OBSERVATION] });

    expect(capture.additionCount).toBe(0);
    expect(capture.completeGuidance).toBe(false);
    expect(() => validateWire(run, [capture])).not.toThrow();
  });

  test("an intact observer hash cannot mask a marker-only, altered, truncated, wrong-role, duplicated, or unterminated payload", () => {
    const run = makeRun();
    expect(MAIN_OBSERVATION.hashes).toContain(sha256(MAIN_EXPECTED));
    const cases: Array<{ name: string; body: WireBody; stage: string }> = [
      {
        name: "marker-only",
        body: bodyWith({ developer: `${ADDITION_MARKER}\n\n${CLOSE_MARKER}` }),
        stage: "wire-guidance",
      },
      {
        name: "altered body",
        body: bodyWith({
          developer: `${MAIN_EXPECTED.slice(0, -CLOSE_MARKER.length)}altered${CLOSE_MARKER}`,
        }),
        stage: "wire-guidance",
      },
      {
        name: "truncated with both markers",
        body: bodyWith({ developer: `${MAIN_EXPECTED.slice(0, 400)}\n\n${CLOSE_MARKER}` }),
        stage: "wire-guidance",
      },
      {
        name: "wrong message role",
        body: bodyWith({ user: MAIN_EXPECTED }),
        stage: "wire-marker",
      },
      {
        name: "wrong agent role body",
        body: bodyWith({ developer: SUB_EXPECTED }),
        stage: "wire-guidance",
      },
      {
        name: "duplicate payload",
        body: bodyWith({ developer: `${MAIN_EXPECTED}\n\n${MAIN_EXPECTED}` }),
        stage: "wire-marker",
      },
      {
        name: "missing closer",
        body: bodyWith({ developer: MAIN_EXPECTED.replace(CLOSE_MARKER, "") }),
        stage: "wire-addition",
      },
    ];

    for (const entry of cases) {
      const capture = summarize({ run, body: entry.body, observations: [MAIN_OBSERVATION] });
      expect(capture.completeGuidance, entry.name).toBe(false);
      expect(rejectionStage(run, [capture]), entry.name).toBe(entry.stage);
    }
  });

  test("exact wire text still requires the observer to record its block hash", () => {
    const run = makeRun();
    const observation = makeObservation("main", { hashes: [] });
    const capture = summarize({
      run,
      body: bodyWith({ developer: MAIN_EXPECTED }),
      observations: [observation],
    });

    expect(capture.completeGuidance).toBe(false);
    expect(rejectionStage(run, [capture])).toBe("wire-guidance");
  });

  test("read success needs the correlated result text and the native error flag, not wire extras", () => {
    const run = makeRun();
    const observations = [MAIN_OBSERVATION];
    const standard = [toolObservation("write"), toolObservation("read")];
    const capturesFor = (turn2: readonly ToolResult[], toolObservations: readonly ToolObservation[] = standard): WireCapture[] => [
      summarize({ run, body: bodyWith({ developer: MAIN_EXPECTED }), observations, toolObservations }),
      summarize({
        run,
        body: bodyWith({ developer: MAIN_EXPECTED, toolResults: [writeResult()] }),
        observations,
        toolObservations,
      }),
      summarize({
        run,
        body: bodyWith({ developer: MAIN_EXPECTED, toolResults: turn2 }),
        observations,
        toolObservations,
      }),
    ];

    const errorBody = bodyWith({ developer: MAIN_EXPECTED, toolResults: [writeResult(), readResult()] });
    const wireRead = (errorBody.messages as Array<Record<string, unknown>>).at(-1);
    expect(wireRead && "isError" in wireRead).toBe(false);

    const cases: Array<{
      name: string;
      turn2: readonly ToolResult[];
      toolObservations?: readonly ToolObservation[];
    }> = [
      {
        name: "native error status",
        turn2: [writeResult(), readResult()],
        toolObservations: [toolObservation("write"), toolObservation("read", { isError: true })],
      },
      {
        name: "missing result",
        turn2: [writeResult(), { id: `${RUN_ID}-other`, content: SCRATCH_WRITE }],
      },
      {
        name: "wrong call id",
        turn2: [writeResult(), { id: `${RUN_ID}-read-other`, content: SCRATCH_WRITE }],
      },
      {
        name: "duplicate result",
        turn2: [readResult(), readResult()],
      },
      {
        name: "empty text",
        turn2: [writeResult(), readResult("")],
      },
      {
        name: "wrong content even with matching event hash and positive metadata",
        turn2: [writeResult(), readResult("HOST_CHECK_OTHER\n")],
        toolObservations: [toolObservation("write"), toolObservation("read", { textHash: sha256("HOST_CHECK_OTHER\n"), hasExpectedText: true })],
      },
      {
        name: "altered wire versus genuine event hash",
        turn2: [writeResult(), readResult()],
        toolObservations: [toolObservation("write"), toolObservation("read", { textHash: sha256("other") })],
      },
      {
        name: "missing event metadata",
        turn2: [writeResult(), readResult()],
        toolObservations: [toolObservation("write")],
      },
      {
        name: "wrong event tool name",
        turn2: [writeResult(), readResult()],
        toolObservations: [toolObservation("write"), toolObservation("read", { toolName: "write" })],
      },
    ];

    for (const entry of cases) {
      const captures = capturesFor(entry.turn2, entry.toolObservations);
      expect(captures[2]?.readResultVerified, entry.name).toBe(false);
      expect(rejectionStage(run, captures), entry.name).toBe("wire-tool-result");
    }
  });
});
