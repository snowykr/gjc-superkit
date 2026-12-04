import { describe, expect, test } from "bun:test";
import activate, { SUPPORTED_GJC_VERSION, selectBehavior } from "./index.ts";
import type { BeforeAgentStartEvent, ExtensionAPI, ExtensionContext, Selection } from "./index.ts";
import { ADDITION_MARKER, buildBehavior } from "./behavior.ts";

const TARGET_MODEL_ID = "openai/gpt-6.2-astra";
const DEFAULT_TOOLS = ["read"];

type StartHandler = (
  event: BeforeAgentStartEvent,
  context: ExtensionContext,
) => { systemPrompt: string[] } | undefined;
type Notification = { message: string; type?: "info" | "warning" | "error" };

function makeContext(overrides: Partial<ExtensionContext> = {}, notifications: Notification[] = []): ExtensionContext {
  return {
    ui: {
      notify(message: string, type?: "info" | "warning" | "error") {
        notifications.push({ message, type });
      },
    },
    model: { id: TARGET_MODEL_ID },
    sessionMetadata: { kind: "main", taskDepth: 0 },
    getActiveTools: () => [...DEFAULT_TOOLS],
    ...overrides,
  };
}

function startEvent(systemPrompt: unknown = ["Host policy"]): BeforeAgentStartEvent {
  return { systemPrompt: systemPrompt as string[] };
}

function expectUnchanged(selection: Selection, prompt: string[], status: "skipped" | "refused", reason: string): void {
  expect(selection.status).toBe(status);
  expect(selection.reason).toBe(reason);
  expect(selection.systemPrompt).toBe(prompt);
}

function expectApplied(
  selection: Selection,
  prompt: string[],
  subagent: boolean,
  tools: readonly string[],
): string {
  expect(selection.status).toBe("applied");
  expect(selection.reason).toBe("additive-only");
  expect(selection.systemPrompt).toHaveLength(prompt.length + 1);
  for (let index = 0; index < prompt.length; index += 1) {
    expect(selection.systemPrompt[index]).toBe(prompt[index]!);
  }
  const addition = selection.systemPrompt[prompt.length]!;
  expect(addition).toBe(buildBehavior(subagent, tools));
  expect(addition).toContain(ADDITION_MARKER);
  return addition;
}

function activateWith(version: unknown): { handler: StartHandler; registrations: string[] } {
  const handlers: StartHandler[] = [];
  const api = {
    pi: { VERSION: version as string },
    on(_event: "before_agent_start", handler: StartHandler) {
      handlers.push(handler);
    },
  } as ExtensionAPI;
  activate(api);
  return { handler: handlers[0]!, registrations: handlers.map(() => "before_agent_start") };
}

describe("version admission", () => {
  test("registers the turn handler only on the exact supported release", () => {
    const { handler, registrations } = activateWith(SUPPORTED_GJC_VERSION);

    expect(SUPPORTED_GJC_VERSION).toBe("0.22.3");
    expect(registrations).toEqual(["before_agent_start"]);
    expect(typeof handler).toBe("function");
  });

  test.each(["0.22.2", "0.22.4", "0.22", "1.0.0", "0.22.3-rc.1", "", " 0.22.3 "])(
    "rejects the incompatible version %p before any handler is registered",
    version => {
      const registrations: string[] = [];
      const api = {
        pi: { VERSION: version },
        on(event: "before_agent_start") {
          registrations.push(event);
        },
      } as ExtensionAPI;

      expect(() => activate(api)).toThrow(/0\.22\.3/);
      expect(registrations).toEqual([]);
    },
  );

  test.each([
    ["a missing root namespace", {}],
    ["a missing version", { pi: {} }],
    ["a non-string version", { pi: { VERSION: 22 } }],
    ["a null root namespace", { pi: null }],
  ])("rejects %s before any handler is registered", (_label, partial) => {
    const registrations: string[] = [];
    const api = {
      pi: (partial as unknown as { pi?: unknown }).pi,
      on(event: string) {
        registrations.push(event);
      },
    } as unknown as ExtensionAPI;

    expect(() => activate(api)).toThrow(/0\.22\.3/);
    expect(registrations).toEqual([]);
  });
});

describe("target model selection", () => {
  test.each([
    "openai/gpt-6.2-astra",
    "openai-codex/gpt-6.2-sol",
    "team@gateway/gpt-6.2-astra:2026",
    "gpt-6-2-sol",
    "gpt62-astra",
    "gpt6.2-sol",
    "GPT 6.2 Sol",
    "[Gateway] GPT 6.2 Astra",
    "gpt-6.2-astra-fast",
    "gpt-6.2-sol:high",
  ])("appends once to the target Astra/Sol ID %s without rewriting the baseline", id => {
    const prompt = ["Host policy", "Project instructions"];
    const snapshot = [...prompt];
    const selection = selectBehavior(startEvent(prompt), makeContext({ model: { id } }));

    expectApplied(selection, prompt, false, DEFAULT_TOOLS);
    expect(selection.systemPrompt).not.toBe(prompt);
    expect(prompt).toEqual(snapshot);
  });

  test.each([
    { id: "deployment-42", name: "GPT 6.2 Sol" },
    { id: "opaque", name: "OpenAI GPT 6.2 Astra" },
    { id: "tenant/deployment", name: "gateway/gpt-6.2-sol:high" },
    { id: "opaque", name: "GPT 6.2 Astra (latest)" },
  ])("matches a target model through its display name ($name)", model => {
    const prompt = ["Host policy"];
    const selection = selectBehavior(startEvent(prompt), makeContext({ model }));

    expectApplied(selection, prompt, false, DEFAULT_TOOLS);
  });

  test.each([
    "gpt-6.1-astra",
    "gpt-6.1-sol",
    "gpt-6.1-luna",
    "gpt-6.2-luna",
    "gpt-6.20-astra",
    "gpt-6.2-astral",
    "gpt-6.2-solar",
    "gpt-6.2-astrax",
    "notgpt-6.2-astra",
    "agpt-6.2-sol",
    "gptx-6.2-astra",
    "gpt-7-astra",
    "gpt-5.6-sol",
    "gpt-6.2",
  ])("leaves non-target or lookalike ID %s untouched with original array identity", id => {
    const prompt = ["Host policy"];
    const selection = selectBehavior(startEvent(prompt), makeContext({ model: { id } }));

    expectUnchanged(selection, prompt, "skipped", "non-target-model");
  });

  test("does not read the tool view for a non-target model", () => {
    const prompt = ["Host policy"];
    const context = makeContext({
      model: { id: "gpt-6.2-luna" },
      getActiveTools() {
        throw new Error("tool view must not be read");
      },
    });

    expectUnchanged(selectBehavior(startEvent(prompt), context), prompt, "skipped", "non-target-model");
  });
});

describe("model and session metadata validation", () => {
  test.each([
    ["missing model", undefined],
    ["name without an id", { name: "GPT 6.2 Astra" } as unknown as ExtensionContext["model"]],
    ["empty id", { id: "" }],
    ["blank id", { id: " \t\n" }],
    ["non-string id", { id: 42 } as unknown as ExtensionContext["model"]],
    ["null display name", { id: TARGET_MODEL_ID, name: null } as unknown as ExtensionContext["model"]],
    ["numeric display name", { id: TARGET_MODEL_ID, name: 7 } as unknown as ExtensionContext["model"]],
  ])("skips an unknown model (%s) with the original prompt identity", (_label, model) => {
    const prompt = ["Host policy", "Project instructions"];
    const selection = selectBehavior(startEvent(prompt), makeContext({ model }));

    expectUnchanged(selection, prompt, "skipped", "unknown-model");
  });

  test.each([
    ["missing metadata", undefined],
    ["unknown kind", { kind: "worker", taskDepth: 0 } as unknown as ExtensionContext["sessionMetadata"]],
    ["undefined kind", { kind: undefined, taskDepth: 0 } as unknown as ExtensionContext["sessionMetadata"]],
    ["missing depth", { kind: "sub" } as unknown as ExtensionContext["sessionMetadata"]],
    ["negative depth", { kind: "main", taskDepth: -1 } as unknown as ExtensionContext["sessionMetadata"]],
    ["fractional depth", { kind: "sub", taskDepth: 0.5 } as unknown as ExtensionContext["sessionMetadata"]],
    ["string depth", { kind: "main", taskDepth: "0" } as unknown as ExtensionContext["sessionMetadata"]],
    ["null metadata", null as unknown as ExtensionContext["sessionMetadata"]],
  ])("refuses unknown session metadata (%s) without changing the prompt", (_label, sessionMetadata) => {
    const prompt = ["Host policy"];
    const selection = selectBehavior(startEvent(prompt), makeContext({ sessionMetadata }));

    expectUnchanged(selection, prompt, "refused", "unknown-session-role");
  });

  test.each([
    ["a non-zero main depth", { kind: "main", taskDepth: 1 } as const],
    ["a main agent type", { kind: "main", taskDepth: 0, currentAgentType: "explorer" } as const],
    ["a main parent prefix", { kind: "main", taskDepth: 0, parentTaskPrefix: "task-1" } as const],
  ])("refuses contradictory main role metadata (%s)", (_label, sessionMetadata) => {
    const prompt = ["Host policy"];
    const selection = selectBehavior(startEvent(prompt), makeContext({ sessionMetadata }));

    expectUnchanged(selection, prompt, "refused", "contradictory-main-role");
  });

  test("main and sub sessions select their own additive guidance", () => {
    const tools = ["read", "ask", "todo_write", "subagent"];
    const mainPrompt = ["Host policy"];
    const main = selectBehavior(startEvent(mainPrompt), makeContext({ getActiveTools: () => tools }));
    expectApplied(main, mainPrompt, false, tools);

    const subPrompt = ["Host policy"];
    const sub = selectBehavior(
      startEvent(subPrompt),
      makeContext({
        sessionMetadata: {
          kind: "sub",
          taskDepth: 2,
          parentTaskPrefix: "task-7",
          currentAgentType: "security-reviewer",
        },
        getActiveTools: () => tools,
      }),
    );
    expectApplied(sub, subPrompt, true, tools);

    const shallowChildPrompt = ["Host policy"];
    const shallowChild = selectBehavior(
      startEvent(shallowChildPrompt),
      makeContext({ sessionMetadata: { kind: "sub", taskDepth: 0 } }),
    );
    expectApplied(shallowChild, shallowChildPrompt, true, DEFAULT_TOOLS);
  });
});

describe("additive prompt preservation", () => {
  test("preserves host, project, rules, ROLE and custom blocks byte for byte", () => {
    const blocks = [
      "<host-policy>Host approval gates stay authoritative.</host-policy>",
      "<project-rules>\nNever touch production data.\n</project-rules>",
      "§ Repository rules\nUse existing conventions.",
      "ROLE\nYou are the repository specialist; stay in your lane.",
      "<custom-user-note>Keep my exact wording — 日本語 ✓\n</custom-user-note>",
      '<unfamiliar-template data-kind="opaque">\n{keep this placeholder}\n</unfamiliar-template>',
    ];
    const prompt = [...blocks];
    const selection = selectBehavior(startEvent(prompt), makeContext({ getActiveTools: () => ["ask"] }));

    expectApplied(selection, prompt, false, ["ask"]);
    expect(prompt).toEqual(blocks);
  });

  test.each([
    ["an exact marker block", [ADDITION_MARKER]],
    ["an embedded marker", [`<user-note>\n${ADDITION_MARKER}\n</user-note>`]],
    ["a marker in a later block", ["Host policy", "Project rules", ADDITION_MARKER]],
    ["a foreign addition-shaped template", [`<project-notes>\n${ADDITION_MARKER}\nkeep this text\n</project-notes>`]],
  ])("refuses preexisting %s without removing foreign content", (_label, prompt) => {
    const snapshot = [...prompt];
    const selection = selectBehavior(startEvent(prompt), makeContext({ getActiveTools: () => ["ask"] }));

    expectUnchanged(selection, prompt, "refused", "preexisting-addition-marker");
    expect(prompt).toEqual(snapshot);
  });

  test("repeated baseline turns add once and replaying a result is refused without accumulation", () => {
    const baseline = ["Host policy", "Project instructions"];
    const context = makeContext({ getActiveTools: () => ["ask"] });

    const first = selectBehavior(startEvent(baseline), context);
    const second = selectBehavior(startEvent(baseline), context);
    const rebuilt = selectBehavior(startEvent([...baseline]), context);

    for (const selection of [first, second, rebuilt]) {
      expectApplied(selection, baseline, false, ["ask"]);
    }
    expect(baseline).toHaveLength(2);
    expect(second.systemPrompt[baseline.length]).toBe(first.systemPrompt[baseline.length]!);
    expect(rebuilt.systemPrompt[baseline.length]).toBe(first.systemPrompt[baseline.length]!);

    const replay = first.systemPrompt;
    const replaySelection = selectBehavior(startEvent(replay), context);
    expectUnchanged(replaySelection, replay, "refused", "preexisting-addition-marker");
    expect(replaySelection.systemPrompt).toHaveLength(baseline.length + 1);
    expect(replaySelection.systemPrompt[baseline.length]).toBe(first.systemPrompt[baseline.length]!);
  });
});

describe("tool contract", () => {
  test("forwards supported task and subagent tools without conflating or filtering them", () => {
    const cases = [
      { subagent: false, metadata: { kind: "main", taskDepth: 0 } as const },
      { subagent: true, metadata: { kind: "sub", taskDepth: 1 } as const },
    ];

    for (const { subagent, metadata } of cases) {
      for (const tools of [["task"], ["subagent"], ["task", "subagent"]]) {
        const prompt = ["Host policy"];
        const selection = selectBehavior(
          startEvent(prompt),
          makeContext({ sessionMetadata: metadata, getActiveTools: () => tools }),
        );

        expectApplied(selection, prompt, subagent, tools);
      }
    }
  });

  test("reads the live tool view once per applied turn without mutating it", () => {
    const tools = Object.freeze(["read", "ask"]);
    let reads = 0;
    const context = makeContext({
      getActiveTools() {
        reads += 1;
        return tools as unknown as string[];
      },
    });

    const prompt = ["Host policy"];
    const selection = selectBehavior(startEvent(prompt), context);

    expectApplied(selection, prompt, false, tools);
    expect(reads).toBe(1);
    expect(tools).toEqual(["read", "ask"]);
  });

  test.each([
    ["a missing method", undefined],
    ["a null method", null],
    ["a non-function method", "ask"],
  ])("refuses %s explicitly instead of trusting an empty tool view", (_label, getActiveTools) => {
    const prompt = ["Host policy"];
    const context = {
      ...makeContext(),
      getActiveTools,
    } as unknown as ExtensionContext;

    const selection = selectBehavior(startEvent(prompt), context);
    expectUnchanged(selection, prompt, "refused", "unknown-tool-contract");
  });

  test("refuses a throwing tool view without surfacing the thrown error", () => {
    const prompt = ["Host policy"];
    const context = makeContext({
      getActiveTools() {
        throw new Error("private host detail");
      },
    });

    const selection = selectBehavior(startEvent(prompt), context);
    expectUnchanged(selection, prompt, "refused", "unknown-tool-contract");
  });

  test.each([
    ["a null tool list", null],
    ["a string tool list", "ask"],
    ["an array-like tool list", { 0: "ask", length: 1 }],
    ["a non-string tool member", ["ask", 7]],
    ["a null tool member", ["ask", null]],
  ])("refuses %s and preserves the input identity", (_label, tools) => {
    const prompt = ["Host policy"];
    const selection = selectBehavior(
      startEvent(prompt),
      makeContext({ getActiveTools: () => tools as unknown as string[] }),
    );

    expectUnchanged(selection, prompt, "refused", "unknown-tool-contract");
  });
});

describe("live context reads", () => {
  test("reads model, session metadata and tools fresh on every invocation", () => {
    let model: ExtensionContext["model"] = { id: TARGET_MODEL_ID };
    let sessionMetadata: ExtensionContext["sessionMetadata"] = { kind: "main", taskDepth: 0 };
    let tools = ["read"];
    const context: ExtensionContext = {
      ui: { notify() {} },
      get model() {
        return model;
      },
      get sessionMetadata() {
        return sessionMetadata;
      },
      getActiveTools() {
        return tools;
      },
    };
    const prompt = ["Host policy"];

    const first = selectBehavior(startEvent(prompt), context);
    expectApplied(first, prompt, false, ["read"]);

    model = { id: "gpt-6.2-luna" };
    sessionMetadata = { kind: "sub", taskDepth: 1 };
    tools = ["ask"];
    expectUnchanged(selectBehavior(startEvent(prompt), context), prompt, "skipped", "non-target-model");

    model = undefined;
    expectUnchanged(selectBehavior(startEvent(prompt), context), prompt, "skipped", "unknown-model");

    model = { id: TARGET_MODEL_ID };
    const sub = selectBehavior(startEvent(prompt), context);
    expectApplied(sub, prompt, true, ["ask"]);

    sessionMetadata = { kind: "main", taskDepth: 0 };
    tools = ["ask", "todo_write"];
    const backOnMain = selectBehavior(startEvent(prompt), context);
    expectApplied(backOnMain, prompt, false, ["ask", "todo_write"]);
  });
});

describe("refusal warnings", () => {
  test("a metadata refusal warns once per reason and skips produce no UI side effects", () => {
    const { handler } = activateWith(SUPPORTED_GJC_VERSION);
    const notifications: Notification[] = [];

    const refused = handler(startEvent(["Host policy"]), makeContext({ sessionMetadata: undefined }, notifications));
    expect(refused).toBeUndefined();
    expect(notifications).toHaveLength(1);
    expect(notifications[0]!.type).toBe("warning");
    expect(notifications[0]!.message).toContain("unknown-session-role");

    handler(startEvent(["Host policy", "Project rules"]), makeContext({ sessionMetadata: undefined }, notifications));
    expect(notifications).toHaveLength(1);

    handler(startEvent(["Host policy"]), makeContext({ model: { id: "gpt-6.2-luna" } }, notifications));
    handler(startEvent(["Host policy"]), makeContext({ model: undefined }, notifications));
    expect(notifications).toHaveLength(1);
  });

  test("distinct refusal reasons each warn once", () => {
    const { handler } = activateWith(SUPPORTED_GJC_VERSION);
    const notifications: Notification[] = [];

    expect(handler(startEvent(["Host policy"]), makeContext({ sessionMetadata: undefined }, notifications))).toBeUndefined();
    expect(handler(startEvent([]), makeContext({}, notifications))).toBeUndefined();
    expect(
      handler(startEvent(["Host policy"]), makeContext({ getActiveTools: () => [] as unknown as string[] }, notifications)),
    ).toBeDefined();
    expect(notifications.map(notification => notification.type)).toEqual(["warning", "warning"]);
    expect(notifications[0]!.message).toContain("unknown-session-role");
    expect(notifications[1]!.message).toContain("invalid-prompt-blocks");

    expect(handler(startEvent([]), makeContext({}, notifications))).toBeUndefined();
    expect(notifications).toHaveLength(2);
  });

  test("warnings never echo the host prompt or tool configuration", () => {
    const { handler } = activateWith(SUPPORTED_GJC_VERSION);
    const notifications: Notification[] = [];
    const secret = "HOST-PRIVATE-PROMPT-CONTENT";

    handler(startEvent([secret]), makeContext({ sessionMetadata: undefined }, notifications));
    handler(
      startEvent([secret]),
      makeContext({ getActiveTools: () => ["private-tool", 7] as unknown as string[] }, notifications),
    );

    expect(notifications).toHaveLength(2);
    for (const notification of notifications) {
      expect(notification.message).not.toContain(secret);
      expect(notification.message).not.toContain("private-tool");
    }
  });

  test("tool contract refusals warn without letting a host tool error escape", () => {
    const { handler } = activateWith(SUPPORTED_GJC_VERSION);
    const notifications: Notification[] = [];
    const context = makeContext(
      {
        getActiveTools() {
          throw new Error("private host detail");
        },
      },
      notifications,
    );

    expect(handler(startEvent(["Host policy"]), context)).toBeUndefined();
    expect(notifications).toHaveLength(1);
    expect(notifications[0]!.type).toBe("warning");
    expect(notifications[0]!.message).toContain("unknown-tool-contract");
    expect(notifications[0]!.message).not.toContain("private host detail");

    expect(handler(startEvent(["Host policy"]), context)).toBeUndefined();
    expect(notifications).toHaveLength(1);
  });

  test("a throwing or absent notification surface cannot corrupt the turn result", () => {
    const { handler } = activateWith(SUPPORTED_GJC_VERSION);
    const throwing = makeContext({
      sessionMetadata: undefined,
      ui: {
        notify() {
          throw new Error("notification surface unavailable");
        },
      },
    });
    const absent = makeContext({ sessionMetadata: undefined, ui: undefined });

    expect(handler(startEvent(["Host policy"]), throwing)).toBeUndefined();
    expect(handler(startEvent(["Host policy"]), absent)).toBeUndefined();
  });

  test("normal applied turns have no UI side effects", () => {
    const { handler } = activateWith(SUPPORTED_GJC_VERSION);
    const notifications: Notification[] = [];
    const result = handler(startEvent(["Host policy"]), makeContext({}, notifications));

    expect(result).toBeDefined();
    expect(notifications).toEqual([]);
  });
});

describe("default activation", () => {
  test("returns only the replaced turn prompt and keeps foreign blocks untouched", () => {
    const { handler, registrations } = activateWith(SUPPORTED_GJC_VERSION);
    expect(registrations).toHaveLength(1);

    const blocks = ["Host policy", "Project rules", "<custom-user-note>Keep me</custom-user-note>"];
    const result = handler(startEvent(blocks), makeContext({ getActiveTools: () => ["ask"] }));

    if (!result) throw new Error("Expected an applied activation result");
    expect(Object.keys(result)).toEqual(["systemPrompt"]);
    expect(result.systemPrompt).toHaveLength(blocks.length + 1);
    for (let index = 0; index < blocks.length; index += 1) {
      expect(result.systemPrompt[index]).toBe(blocks[index]!);
    }
    expect(result.systemPrompt[blocks.length]).toBe(buildBehavior(false, ["ask"]));
    expect(result.systemPrompt[blocks.length]).toContain(ADDITION_MARKER);
    expect(blocks).toHaveLength(3);

    expect(handler(startEvent(blocks), makeContext({ model: { id: "gpt-6.2-luna" } }))).toBeUndefined();
    expect(handler(startEvent([ADDITION_MARKER]), makeContext())).toBeUndefined();
    expect(handler(startEvent(blocks), makeContext({ sessionMetadata: undefined }))).toBeUndefined();
  });

  test("registered handler follows the live model getter off target and back", () => {
    const { handler } = activateWith(SUPPORTED_GJC_VERSION);
    let current: ExtensionContext["model"] = { id: TARGET_MODEL_ID };
    const context: ExtensionContext = {
      ui: { notify() {} },
      get model() {
        return current;
      },
      sessionMetadata: { kind: "main", taskDepth: 0 },
      getActiveTools: () => [],
    };
    const event = startEvent(["Host policy"]);

    const first = handler(event, context);
    expect(first).toBeDefined();
    expect(first!.systemPrompt[0]).toBe("Host policy");
    expect(first!.systemPrompt[1]).toBe(buildBehavior(false, []));

    current = { id: "gpt-6.2-luna" };
    expect(handler(event, context)).toBeUndefined();

    current = undefined;
    expect(handler(event, context)).toBeUndefined();

    current = { id: "openai/gpt-6.2-sol" };
    const restored = handler(event, context);
    expect(restored).toBeDefined();
    expect(restored!.systemPrompt[0]).toBe("Host policy");
    expect(restored!.systemPrompt[1]).toBe(buildBehavior(false, []));
  });
});
