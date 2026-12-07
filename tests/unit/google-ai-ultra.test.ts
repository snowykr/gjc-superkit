import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AuthStorage } from "@oh-my-pi/pi-ai/auth-storage";
import type { Context, Model } from "@oh-my-pi/pi-ai";
import { Effort } from "@oh-my-pi/pi-catalog/effort";
import { registerOAuthProvider } from "@oh-my-pi/pi-ai/oauth";
import { generateDpopKey } from "@oh-my-pi/pi-ai/oauth/dpop";
import {
  PI_GOOGLE_AI_ULTRA_CLIENT,
  piGoogleOAuthProvider,
  piUserAgent,
  refreshPiCredential,
} from "../../google-ai-ultra/auth";
import { buildPiInteractionsRequest, sanitizeSurrogates, SKIP_THOUGHT_SIGNATURE } from "../../google-ai-ultra/request";
import type { PiInteractionsRequest } from "../../google-ai-ultra/request";
import { streamPiInteractions } from "../../google-ai-ultra/index";

registerOAuthProvider(piGoogleOAuthProvider);

const model: Model<"google-interactions"> = {
  id: "gemini-4-hydrogen",
  name: "Gemini 4 Hydrogen",
  provider: "google-ai-ultra",
  api: "google-interactions",
  identity: { class: "gemini" },
  compat: undefined,
  baseUrl: "https://generativelanguage.googleapis.com/v1beta",
  reasoning: true,
  input: ["text", "image"],
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  contextWindow: 1_048_576,
  maxTokens: 65_536,
};

const usage = {
  input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0,
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
};

const readTool = {
  name: "read",
  description: "Read a file",
  parameters: {
    type: "object",
    properties: { path: { type: "string" } },
    required: ["path"],
    additionalProperties: false,
  },
};

function conversation(): Context {
  return {
    systemPrompt: ["You are a test."],
    tools: [readTool] as never,
    messages: [
      { role: "user", content: "hello", timestamp: 1 },
      {
        role: "assistant",
        api: "google-interactions",
        provider: "google-ai-ultra",
        model: "gemini-4-hydrogen",
        usage,
        stopReason: "toolUse",
        timestamp: 2,
        content: [
          { type: "thinking", thinking: "why", thinkingSignature: "sig-1" },
          { type: "text", text: "first" },
          { type: "text", text: "second" },
          { type: "toolCall", id: "call_1", name: "read", arguments: { path: "x" } },
        ],
      },
      {
        role: "toolResult",
        toolCallId: "call_1",
        toolName: "read",
        isError: false,
        timestamp: 3,
        content: [{ type: "text", text: "contents" }],
      },
      {
        role: "user",
        timestamp: 4,
        content: [{ type: "text", text: "and this" }, { type: "image", mimeType: "image/png", data: "AAA" }],
      },
    ],
  };
}

/** The body pi's `buildRequest` produces for `conversation()`. */
const expectedBody: PiInteractionsRequest = {
  model: "gemini-4-hydrogen",
  store: false,
  stream: true,
  system_instruction: "You are a test.",
  tools: [
    {
      type: "function",
      name: "read",
      description: "Read a file",
      parameters: {
        type: "object",
        properties: { path: { type: "string" } },
        required: ["path"],
        additionalProperties: false,
      },
    },
  ],
  generation_config: { thinking_level: "high", thinking_summaries: "auto", max_output_tokens: 2048 },
  input: [
    { type: "user_input", content: [{ type: "text", text: "hello" }] },
    { type: "thought", signature: "sig-1", summary: [{ type: "text", text: "why" }] },
    { type: "model_output", content: [{ type: "text", text: "first" }, { type: "text", text: "second" }] },
    { type: "function_call", id: "call_1", name: "read", arguments: { path: "x" } },
    { type: "function_result", call_id: "call_1", name: "read", result: "contents" },
    {
      type: "user_input",
      content: [{ type: "text", text: "and this" }, { type: "image", mime_type: "image/png", data: "AAA" }],
    },
  ],
};

test("the body is pi's buildRequest, field for field", () => {
  expect(buildPiInteractionsRequest(model, conversation(), { thinkingLevel: "HIGH", maxTokens: 2048 } as never))
    .toEqual(expectedBody);
});

test("a turn with no caller cap omits max_output_tokens, as pi's buildRequest does", () => {
  const body = buildPiInteractionsRequest(model, conversation(), {});
  expect(body.generation_config?.max_output_tokens).toBeUndefined();
});

test("system_instruction drops unpaired surrogates, as pi's buildRequest does", () => {
  const context: Context = { systemPrompt: ["A\uD800B"], messages: [] };
  expect(buildPiInteractionsRequest(model, context, {}).system_instruction).toBe("AB");
});

test("a signed thought with empty text replays as a bare signed thought", () => {
  const context: Context = {
    messages: [{
      role: "assistant", api: "google-interactions", provider: "google-ai-ultra",
      model: "gemini-4-hydrogen", usage, stopReason: "stop", timestamp: 1,
      content: [{ type: "thinking", thinking: "  ", thinkingSignature: "sig-2" }],
    }],
  };
  expect(buildPiInteractionsRequest(model, context, {}).input).toEqual([
    { type: "thought", signature: "sig-2" },
  ]);
});

test("an unsigned empty thought is dropped and its call gets pi's skip sentinel", () => {
  const context: Context = {
    messages: [{
      role: "assistant", api: "google-interactions", provider: "google-ai-ultra",
      model: "gemini-4-hydrogen", usage, stopReason: "toolUse", timestamp: 1,
      content: [
        { type: "thinking", thinking: "" },
        { type: "toolCall", id: "call_2", name: "read", arguments: {} },
      ],
    }],
  };
  // pi's transformMessages drops the empty unsigned thought and synthesizes the
  // missing result; convertMessages then signs the call with the skip sentinel.
  expect(buildPiInteractionsRequest(model, context, {}).input).toEqual([
    { type: "thought", signature: SKIP_THOUGHT_SIGNATURE },
    { type: "function_call", id: "call_2", name: "read", arguments: {} },
    {
      type: "function_result",
      call_id: "call_2",
      name: "read",
      result: "No result provided",
      is_error: true,
    },
  ]);
});

test("another model's thinking is dropped, not replayed as visible text", () => {
  const context: Context = {
    messages: [{
      role: "assistant", api: "anthropic-messages", provider: "anthropic",
      model: "claude-x", usage, stopReason: "stop", timestamp: 1,
      content: [
        { type: "thinking", thinking: "foreign reasoning", thinkingSignature: "sig-x" },
        { type: "text", text: "answer" },
      ],
    }],
  } as Context;
  expect(buildPiInteractionsRequest(model, context, {}).input).toEqual([
    { type: "model_output", content: [{ type: "text", text: "answer" }] },
  ]);
});

test("an errored turn is not replayed, as in pi", () => {
  const context: Context = {
    messages: [
      { role: "user", content: "hi", timestamp: 1 },
      {
        role: "assistant", api: "google-interactions", provider: "google-ai-ultra",
        model: "gemini-4-hydrogen", usage, stopReason: "error", timestamp: 2,
        content: [{ type: "text", text: "partial" }],
      },
    ],
  };
  expect(buildPiInteractionsRequest(model, context, {}).input).toEqual([
    { type: "user_input", content: [{ type: "text", text: "hi" }] },
  ]);
});

test("a developer message replays as ordered user input, matching the native OMP converter", () => {
  // superstack emits role:developer mode-only instructions (synthetic
  // continuations); the native OMP converter renders them as user_input steps.
  const context: Context = {
    messages: [
      { role: "user", content: "hello", timestamp: 1 },
      {
        role: "assistant", api: "google-interactions", provider: "google-ai-ultra",
        model: "gemini-4-hydrogen", usage, stopReason: "toolUse", timestamp: 2,
        content: [{ type: "toolCall", id: "call_1", name: "read", arguments: { path: "x" } }],
      },
      {
        role: "toolResult", toolCallId: "call_1", toolName: "read", isError: false, timestamp: 3,
        content: [{ type: "text", text: "contents" }],
      },
      { role: "developer", content: "Mode: research. Continue the current run.", synthetic: true, timestamp: 4 },
      { role: "user", content: "and this", timestamp: 5 },
    ],
  };
  expect(buildPiInteractionsRequest(model, context, {}).input).toEqual([
    { type: "user_input", content: [{ type: "text", text: "hello" }] },
    { type: "thought", signature: SKIP_THOUGHT_SIGNATURE },
    { type: "function_call", id: "call_1", name: "read", arguments: { path: "x" } },
    { type: "function_result", call_id: "call_1", name: "read", result: "contents" },
    { type: "user_input", content: [{ type: "text", text: "Mode: research. Continue the current run." }] },
    { type: "user_input", content: [{ type: "text", text: "and this" }] },
  ]);
});

test("a developer message carries text and images in order, like a user message", () => {
  const context: Context = {
    messages: [
      { role: "user", content: "hello", timestamp: 1 },
      {
        role: "assistant", api: "google-interactions", provider: "google-ai-ultra",
        model: "gemini-4-hydrogen", usage, stopReason: "stop", timestamp: 2,
        content: [{ type: "text", text: "ok" }],
      },
      {
        role: "developer", timestamp: 3,
        content: [
          { type: "text", text: "dev" },
          { type: "image", mimeType: "image/jpeg", data: "ZZZ" },
          { type: "text", text: "after" },
        ],
      },
      { role: "user", content: "next", timestamp: 4 },
    ],
  };
  expect(buildPiInteractionsRequest(model, context, {}).input).toEqual([
    { type: "user_input", content: [{ type: "text", text: "hello" }] },
    { type: "model_output", content: [{ type: "text", text: "ok" }] },
    {
      type: "user_input",
      content: [
        { type: "text", text: "dev" },
        { type: "image", mime_type: "image/jpeg", data: "ZZZ" },
        { type: "text", text: "after" },
      ],
    },
    { type: "user_input", content: [{ type: "text", text: "next" }] },
  ]);
});

test("a developer turn closes a pending call with pi's synthetic error result", () => {
  const context: Context = {
    messages: [
      {
        role: "assistant", api: "google-interactions", provider: "google-ai-ultra",
        model: "gemini-4-hydrogen", usage, stopReason: "toolUse", timestamp: 1,
        content: [{ type: "toolCall", id: "call_2", name: "read", arguments: {} }],
      },
      { role: "developer", content: "continue", timestamp: 2 },
      { role: "user", content: "next", timestamp: 3 },
    ],
  };
  expect(buildPiInteractionsRequest(model, context, {}).input).toEqual([
    { type: "thought", signature: SKIP_THOUGHT_SIGNATURE },
    { type: "function_call", id: "call_2", name: "read", arguments: {} },
    {
      type: "function_result",
      call_id: "call_2",
      name: "read",
      result: "No result provided",
      is_error: true,
    },
    { type: "user_input", content: [{ type: "text", text: "continue" }] },
    { type: "user_input", content: [{ type: "text", text: "next" }] },
  ]);
});

test("a result before a developer turn is not duplicated", () => {
  const context: Context = {
    messages: [
      {
        role: "assistant", api: "google-interactions", provider: "google-ai-ultra",
        model: "gemini-4-hydrogen", usage, stopReason: "toolUse", timestamp: 1,
        content: [{ type: "toolCall", id: "call_3", name: "read", arguments: {} }],
      },
      {
        role: "toolResult", toolCallId: "call_3", toolName: "read", isError: false, timestamp: 2,
        content: [{ type: "text", text: "done" }],
      },
      { role: "developer", content: "continue", timestamp: 3 },
    ],
  };
  const results = buildPiInteractionsRequest(model, context, {}).input
    .filter(step => step.type === "function_result");
  expect(results).toEqual([
    { type: "function_result", call_id: "call_3", name: "read", result: "done" },
  ]);
});

test("a developer image becomes pi's placeholder on a text-only model", () => {
  const textOnly: Model<"google-interactions"> = { ...model, id: "gemini-4-hydrogen-text", input: ["text"] };
  const context: Context = {
    messages: [{
      role: "developer", timestamp: 1,
      content: [
        { type: "text", text: "dev" },
        { type: "image", mimeType: "image/png", data: "AAA" },
        { type: "text", text: "after" },
      ],
    }],
  };
  expect(buildPiInteractionsRequest(textOnly, context, {}).input).toEqual([
    {
      type: "user_input",
      content: [
        { type: "text", text: "dev" },
        { type: "text", text: "(image omitted: model does not support images)" },
        { type: "text", text: "after" },
      ],
    },
  ]);
});

test("a usage anchor already covers the prompt, so the cap is not counted twice", () => {
  // pi: usage 1,020,000 with a 1,048,576 window and a 4,096/15% margin leaves 24,480.
  const context: Context = {
    systemPrompt: ["abc"],
    messages: [
      { role: "user", content: "hi", timestamp: 1 },
      {
        role: "assistant", api: "google-interactions", provider: "google-ai-ultra",
        model: "gemini-4-hydrogen", stopReason: "stop", timestamp: 2,
        usage: { input: 1_020_000, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 1_020_000,
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
        content: [{ type: "text", text: "ok" }],
      },
    ],
  };
  const body = buildPiInteractionsRequest(model, context, { maxTokens: 65_536 });
  expect(body.generation_config?.max_output_tokens).toBe(24_480);
});

test("a later declaration of a tool replaces the earlier one in its position", () => {
  const context: Context = {
    messages: [],
    tools: [
      { name: "a", description: "first", parameters: { type: "object", properties: {} } },
      { name: "b", description: "b", parameters: { type: "object", properties: {} } },
      { name: "a", description: "second", parameters: { type: "object", properties: {} } },
    ] as never,
  };
  expect(buildPiInteractionsRequest(model, context, {}).tools?.map(tool => [tool.name, tool.description]))
    .toEqual([["a", "second"], ["b", "b"]]);
});

test("a declared JSON Schema is sent untouched, as pi passes it through", () => {
  const context: Context = {
    messages: [],
    tools: [{
      name: "raw",
      description: "",
      parameters: { type: "object", properties: { value: {} }, additionalProperties: false },
    }] as never,
  };
  expect(buildPiInteractionsRequest(model, context, {}).tools).toEqual([
    {
      type: "function",
      name: "raw",
      description: "",
      parameters: { type: "object", properties: { value: {} }, additionalProperties: false },
    },
  ]);
});

test("unpaired surrogates are removed, not replaced", () => {
  expect(sanitizeSurrogates("a\uD800b")).toBe("ab");
  expect(sanitizeSurrogates("🙈")).toBe("🙈");
});

test("pi's User-Agent names pi and its version", () => {
  expect(piUserAgent()).toMatch(/^pi\/1\.8\.0 \(.+; bun\/.+; .+\)$/);
});

const completeSse = [
  'event: step.start\ndata: {"event_type":"step.start","index":0,"step":{"type":"model_output","content":[]}}\n\n',
  'event: step.delta\ndata: {"event_type":"step.delta","index":0,"delta":{"type":"text","text":"Hi"}}\n\n',
  'event: step.stop\ndata: {"event_type":"step.stop","index":0}\n\n',
  'event: interaction.completed\ndata: {"event_type":"interaction.completed","interaction":{"status":"completed","usage":{"total_tokens":12,"total_input_tokens":10,"total_output_tokens":2}}}\n\n',
].join("");

test("the stream sends pi's body, User-Agent and OMP's access token, exactly once", async () => {
  const captured: { url: string; headers: Record<string, string>; body: unknown }[] = [];
  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
    captured.push({
      url: String(input),
      headers: Object.fromEntries(new Headers(init?.headers)),
      body: JSON.parse(String(init?.body)),
    });
    return new Response(completeSse, { status: 200, headers: { "content-type": "text/event-stream" } });
  }) as never;

  const stream = streamPiInteractions(model, conversation(), {
    apiKey: "omp-db-access-token",
    thinkingLevel: "HIGH",
    maxTokens: 2048,
    fetch: fetchImpl,
  } as never);
  for await (const _ of stream) {
    // drain the real SSE parser
  }

  expect(captured).toHaveLength(1);
  const request = captured[0];
  expect(request?.url).toBe(
    "https://generativelanguage.googleapis.com/v1beta/interactions:createPerUserQuota",
  );
  // Exactly the headers pi's interactions request carries, no model extras.
  expect(request?.headers).toEqual({
    accept: "text/event-stream",
    "content-type": "application/json",
    authorization: "Bearer omp-db-access-token",
    "user-agent": piUserAgent(),
  });
  // Literal pi body, not this module's own output.
  expect(request?.body).toEqual(expectedBody);
});

test("a payload hook returning null sends the four bytes null, as pi does", async () => {
  const bodies: string[] = [];
  const fetchImpl = (async (_input: string | URL | Request, init?: RequestInit) => {
    bodies.push(String(init?.body));
    return new Response(completeSse, { status: 200, headers: { "content-type": "text/event-stream" } });
  }) as never;

  const stream = streamPiInteractions(model, conversation(), {
    apiKey: "omp-db-access-token",
    maxTokens: 2048,
    onPayload: () => null,
    fetch: fetchImpl,
  } as never);
  for await (const _ of stream) {
    // drain
  }
  expect(bodies).toEqual(["null"]);
});

test("fragmented signatures replay as AB and the start summary is dropped, as in pi", async () => {
  const sse = [
    'event: step.start\ndata: {"event_type":"step.start","index":0,"step":{"type":"thought","signature":"A","summary":[{"type":"text","text":"why"}]}}\n\n',
    'event: step.delta\ndata: {"event_type":"step.delta","index":0,"delta":{"type":"thought_signature","signature":"B"}}\n\n',
    'event: step.stop\ndata: {"event_type":"step.stop","index":0}\n\n',
    'event: interaction.completed\ndata: {"event_type":"interaction.completed","interaction":{"status":"completed","usage":{"total_tokens":3}}}\n\n',
  ].join("");
  const fetchImpl = (async () =>
    new Response(sse, { status: 200, headers: { "content-type": "text/event-stream" } })) as never;
  const stream = streamPiInteractions(
    model,
    { messages: [{ role: "user", content: "hi", timestamp: 1 }] },
    { apiKey: "token", fetch: fetchImpl } as never,
  );
  const events = [];
  for await (const event of stream) events.push(event);
  const done = events.find(event => event.type === "done");
  expect(done?.type).toBe("done");
  if (done?.type === "done") {
    // pi starts a thought empty and ignores the start's summary text.
    expect(done.message.content[0]).toMatchObject({ type: "thinking", thinking: "", thinkingSignature: "AB" });
    const next = buildPiInteractionsRequest(model, { messages: [done.message] }, { maxTokens: 100 });
    expect(next.input).toEqual([{ type: "thought", signature: "AB" }]);
  }
});

test("a function call's signature does not shift the thought it precedes", async () => {
  const sse = [
    'event: step.start\ndata: {"event_type":"step.start","index":0,"step":{"type":"function_call","id":"call_1","name":"read","arguments":{}}}\n\n',
    'event: step.delta\ndata: {"event_type":"step.delta","index":0,"delta":{"type":"thought_signature","signature":"X"}}\n\n',
    'event: step.stop\ndata: {"event_type":"step.stop","index":0}\n\n',
    'event: step.start\ndata: {"event_type":"step.start","index":1,"step":{"type":"thought","signature":"A"}}\n\n',
    'event: step.delta\ndata: {"event_type":"step.delta","index":1,"delta":{"type":"thought_summary","content":{"type":"text","text":"why"}}}\n\n',
    'event: step.delta\ndata: {"event_type":"step.delta","index":1,"delta":{"type":"thought_signature","signature":"B"}}\n\n',
    'event: step.stop\ndata: {"event_type":"step.stop","index":1}\n\n',
    'event: interaction.completed\ndata: {"event_type":"interaction.completed","interaction":{"status":"completed","usage":{"total_tokens":3}}}\n\n',
  ].join("");
  const fetchImpl = (async () =>
    new Response(sse, { status: 200, headers: { "content-type": "text/event-stream" } })) as never;
  const stream = streamPiInteractions(
    model,
    { messages: [{ role: "user", content: "hi", timestamp: 1 }] },
    { apiKey: "token", fetch: fetchImpl } as never,
  );
  const events = [];
  for await (const event of stream) events.push(event);
  const done = events.find(event => event.type === "done");
  if (done?.type !== "done") throw new Error("expected a done event");
  const thinking = done.message.content.find(block => block.type === "thinking");
  expect(thinking).toMatchObject({ type: "thinking", thinking: "why", thinkingSignature: "AB" });
  const next = buildPiInteractionsRequest(model, { messages: [done.message] }, { maxTokens: 100 });
  expect(next.input.find(step => step.type === "thought" && step.signature === "AB"))
    .toEqual({ type: "thought", signature: "AB", summary: [{ type: "text", text: "why" }] });
});

test("a signed thought after an unsigned one keeps its own signature", async () => {
  const sse = [
    'event: step.start\ndata: {"event_type":"step.start","index":0,"step":{"type":"thought","summary":[{"type":"text","text":"first"}]}}\n\n',
    'event: step.stop\ndata: {"event_type":"step.stop","index":0}\n\n',
    'event: step.start\ndata: {"event_type":"step.start","index":1,"step":{"type":"thought","signature":"A","summary":[{"type":"text","text":"second"}]}}\n\n',
    'event: step.delta\ndata: {"event_type":"step.delta","index":1,"delta":{"type":"thought_signature","signature":"B"}}\n\n',
    'event: step.stop\ndata: {"event_type":"step.stop","index":1}\n\n',
    'event: interaction.completed\ndata: {"event_type":"interaction.completed","interaction":{"status":"completed","usage":{"total_tokens":3}}}\n\n',
  ].join("");
  const fetchImpl = (async () =>
    new Response(sse, { status: 200, headers: { "content-type": "text/event-stream" } })) as never;
  const stream = streamPiInteractions(
    model,
    { messages: [{ role: "user", content: "hi", timestamp: 1 }] },
    { apiKey: "token", fetch: fetchImpl } as never,
  );
  const events = [];
  for await (const event of stream) events.push(event);
  const done = events.find(event => event.type === "done");
  if (done?.type !== "done") throw new Error("expected a done event");
  const [first, second] = done.message.content;
  expect(first?.type).toBe("thinking");
  if (first?.type === "thinking") expect(first.thinkingSignature).toBeUndefined();
  expect(second).toMatchObject({ type: "thinking", thinkingSignature: "AB" });
});

test("the provider name and source identify pi and Superkit", () => {
  expect(piGoogleOAuthProvider.name).toBe("Google AI Ultra (pi)");
  expect(piGoogleOAuthProvider.sourceId).toBe("omp-superkit");
});

test("a grant minted by another client is refused before reuse or refresh", async () => {
  const foreign = { access: "old-access", refresh: "old-refresh", expires: Date.now() + 3_600_000 };
  expect(() => piGoogleOAuthProvider.getApiKey?.(foreign)).toThrow("sign-in is no longer valid");
  await expect(refreshPiCredential(foreign)).rejects.toThrow("sign-in is no longer valid");
  const own = { ...foreign, clientId: PI_GOOGLE_AI_ULTRA_CLIENT.clientId };
  expect(piGoogleOAuthProvider.getApiKey?.(own)).toBe("old-access");
});

const QUOTA_SCOPE = "https://www.googleapis.com/auth/generative-language.peruserquota";
const FULL_SCOPE = `openid email profile ${QUOTA_SCOPE}`;

interface LoginHarnessOptions {
  respond?: (attempt: number, nonce: string | null) => Record<string, unknown>;
  answer?: string;
  claims?: (nonce: string | null) => Record<string, unknown>;
}

async function loginHarness(options: LoginHarnessOptions = {}) {
  const directory = mkdtempSync(join(tmpdir(), "omp-pi-auth-"));
  const storage = await AuthStorage.create(join(directory, "agent.db"));
  const urls: URL[] = [];
  const forms: URLSearchParams[] = [];
  const prompts: string[] = [];
  const close = () => {
    storage.close();
    rmSync(directory, { recursive: true, force: true });
  };
  const claims = options.claims ?? (nonce => ({
    iss: "https://accounts.google.com", aud: PI_GOOGLE_AI_ULTRA_CLIENT.clientId,
    sub: "pi-account", email: "person@example.com", nonce, exp: Math.floor(Date.now() / 1000) + 3600,
  }));
  try {
    const login = await storage.oauth.login("google-ai-ultra", {
      fetch: (async (_url: string | URL | Request, init?: RequestInit) => {
        const form = new URLSearchParams(String(init?.body));
        forms.push(form);
        const nonce = urls.at(-1)?.searchParams.get("nonce") ?? null;
        const idToken = `e30.${Buffer.from(JSON.stringify(claims(nonce))).toString("base64url")}.sig`;
        const override = options.respond?.(forms.length, nonce) ?? {};
        return Response.json({
          token_type: "Bearer", access_token: "pi-access", refresh_token: "pi-refresh",
          expires_in: 3600, scope: FULL_SCOPE, id_token: idToken, ...override,
        });
      }) as never,
      onAuth: info => { urls.push(new URL(info.url)); },
      onPrompt: async prompt => { prompts.push(prompt.message); return options.answer ?? "yes"; },
      onManualCodeInput: async () => {
        const state = urls.at(-1)?.searchParams.get("state");
        return `http://127.0.0.1:8787/oauth2callback?code=code-${forms.length + 1}&state=${state}`;
      },
    });
    return { login, storage, urls, forms, prompts, close };
  } catch (error) {
    close();
    throw error;
  }
}

test("OMP /login runs pi's loopback PKCE flow with pi's client and stores the DPoP grant", async () => {
  const run = await loginHarness({ respond: () => ({ refresh_token_expires_in: 604800 }) });
  try {
    expect(run.login).toEqual({ type: "oauth", email: "person@example.com", accountId: "pi-account" });
    expect(run.urls).toHaveLength(1);
    const authorization = run.urls[0]!;
    expect(authorization.origin).toBe("https://accounts.google.com");
    expect(authorization.searchParams.get("code_challenge_method")).toBe("S256");
    expect(authorization.searchParams.get("scope")).toBe(FULL_SCOPE);
    expect(authorization.searchParams.get("prompt")).toBeNull();
    expect(authorization.searchParams.get("client_id")).toBe(PI_GOOGLE_AI_ULTRA_CLIENT.clientId);
    expect(authorization.searchParams.get("redirect_uri")).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/oauth2callback$/);

    const tokenForm = run.forms[0]!;
    expect(tokenForm.get("grant_type")).toBe("authorization_code");
    expect(tokenForm.get("client_id")).toBe(PI_GOOGLE_AI_ULTRA_CLIENT.clientId);
    expect(tokenForm.get("client_secret")).toBe(PI_GOOGLE_AI_ULTRA_CLIENT.clientSecret);
    expect(tokenForm.get("code_verifier")).toBeTruthy();
    expect(tokenForm.get("code")).toBe("code-1");

    const stored = run.storage.credentials.getOAuth("google-ai-ultra");
    expect(stored).toMatchObject({
      type: "oauth", access: "pi-access", refresh: "pi-refresh",
      accountId: "pi-account", email: "person@example.com",
      dpopKey: { kty: "EC", crv: "P-256" }, scope: FULL_SCOPE,
      clientId: PI_GOOGLE_AI_ULTRA_CLIENT.clientId,
    });
    expect(stored?.refreshExpires).toBeGreaterThan(Date.now());
    // AuthStorage supplies this token to the provider as `options.apiKey`.
    expect(await run.storage.keys.get("google-ai-ultra")).toBe("pi-access");
  } finally {
    run.close();
  }
});

test("a short grant caps the access token at the grant's end", async () => {
  const run = await loginHarness({ respond: () => ({ refresh_token_expires_in: 1 }) });
  try {
    const stored = run.storage.credentials.getOAuth("google-ai-ultra");
    const remaining = (stored?.expires ?? 0) - Date.now();
    expect(remaining).toBeGreaterThan(0);
    expect(remaining).toBeLessThanOrEqual(1_100);
  } finally {
    run.close();
  }
});

test("the code exchange requires token_type Bearer", async () => {
  await expect(loginHarness({ respond: () => ({ token_type: undefined }) })).rejects.toThrow("omitted token_type");
});

test("the ID token must carry an email claim", async () => {
  await expect(loginHarness({
    claims: nonce => ({
      iss: "https://accounts.google.com", aud: PI_GOOGLE_AI_ULTRA_CLIENT.clientId,
      sub: "pi-account", nonce, exp: Math.floor(Date.now() / 1000) + 3600,
    }),
  })).rejects.toThrow("ID token");
});

test("a withheld Gemini scope asks, then retries with prompt=consent", async () => {
  const run = await loginHarness({
    respond: attempt => ({ scope: attempt === 1 ? "openid email profile" : FULL_SCOPE }),
  });
  try {
    expect(run.login).toMatchObject({ type: "oauth", accountId: "pi-account" });
    expect(run.prompts).toHaveLength(1);
    expect(run.urls).toHaveLength(2);
    expect(run.urls[0]?.searchParams.get("prompt")).toBeNull();
    expect(run.urls[1]?.searchParams.get("prompt")).toBe("consent");
    expect(run.urls[1]?.searchParams.get("nonce")).not.toBe(run.urls[0]?.searchParams.get("nonce"));
    expect(run.forms[1]?.get("code")).toBe("code-2");
  } finally {
    run.close();
  }
});

test("a scope miss with no refresh token still reaches the consent retry", async () => {
  const run = await loginHarness({
    respond: attempt => attempt === 1 ? { scope: undefined, refresh_token: undefined } : {},
  });
  try {
    expect(run.prompts).toHaveLength(1);
    expect(run.urls).toHaveLength(2);
    expect(run.urls[1]?.searchParams.get("prompt")).toBe("consent");
    expect(run.login).toMatchObject({ type: "oauth", accountId: "pi-account" });
  } finally {
    run.close();
  }
});

test("declining the consent retry keeps the scope failure", async () => {
  await expect(loginHarness({ respond: () => ({ scope: "openid email profile" }), answer: "no" }))
    .rejects.toThrow("did not grant the Gemini permission");
});

test("refresh retries one nonce challenge and one clock correction", async () => {
  const { privateJwk } = await generateDpopKey();
  const requests: { body: URLSearchParams; headers: Headers; redirect: RequestInit["redirect"] }[] = [];
  const serverSeconds = Math.floor(Date.now() / 1000) - 5;
  const serverDate = new Date(serverSeconds * 1000).toUTCString();
  const original = globalThis.fetch;
  globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
    requests.push({ body: new URLSearchParams(String(init?.body)), headers: new Headers(init?.headers), redirect: init?.redirect });
    if (requests.length === 1) {
      return Response.json({ error: "use_dpop_nonce" }, { status: 400, headers: { "DPoP-Nonce": "next-nonce" } });
    }
    if (requests.length === 2) {
      return Response.json({ error: "invalid_dpop_proof" }, { status: 400, headers: { Date: serverDate } });
    }
    return Response.json({ access_token: "refreshed-access", expires_in: 3600 }, { headers: { "DPoP-Nonce": "next-nonce" } });
  }) as typeof fetch;
  try {
    const refreshed = await refreshPiCredential({
      access: "old-access", refresh: "stored-refresh", expires: 0, dpopKey: privateJwk,
      clientId: PI_GOOGLE_AI_ULTRA_CLIENT.clientId,
    });
    expect(refreshed).toMatchObject({ access: "refreshed-access", refresh: "stored-refresh", dpopNonce: "next-nonce" });
  } finally {
    globalThis.fetch = original;
  }
  expect(requests).toHaveLength(3);
  expect(requests.map(request => request.redirect)).toEqual(["error", "error", "error"]);
  expect(requests[0]?.body.get("client_id")).toBe(PI_GOOGLE_AI_ULTRA_CLIENT.clientId);
  expect(requests[0]?.body.get("client_secret")).toBe(PI_GOOGLE_AI_ULTRA_CLIENT.clientSecret);
  // pi's token fetch sets no User-Agent, so fetch's own default stands.
  expect(requests[0]?.headers.get("user-agent")).toBeNull();
  const nonceProof = JSON.parse(Buffer.from(requests[1]?.headers.get("dpop")?.split(".")[1] ?? "", "base64url").toString());
  expect(nonceProof.nonce).toBe("next-nonce");
  const clockProof = JSON.parse(Buffer.from(requests[2]?.headers.get("dpop")?.split(".")[1] ?? "", "base64url").toString());
  expect(clockProof.nonce).toBe("next-nonce");
  expect(Math.abs(clockProof.iat - serverSeconds)).toBeLessThanOrEqual(2);
});

test("refresh accepts a response without token_type or expires_in and defaults the TTL", async () => {
  const { privateJwk } = await generateDpopKey();
  const original = globalThis.fetch;
  globalThis.fetch = (async (_input: string | URL | Request, _init?: RequestInit) =>
    Response.json({ access_token: "refreshed-access" })) as typeof fetch;
  try {
    const refreshed = await refreshPiCredential({
      access: "old-access", refresh: "stored-refresh", expires: 0, dpopKey: privateJwk,
      clientId: PI_GOOGLE_AI_ULTRA_CLIENT.clientId,
    });
    expect(refreshed.access).toBe("refreshed-access");
    expect(refreshed.refresh).toBe("stored-refresh");
    const remaining = refreshed.expires - Date.now();
    expect(remaining).toBeGreaterThan(3_590_000);
    expect(remaining).toBeLessThanOrEqual(3_599_000);
  } finally {
    globalThis.fetch = original;
  }
});

test("a stale recorded grant end does not block a refresh the server accepts", async () => {
  const { privateJwk } = await generateDpopKey();
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async (_input: string | URL | Request, _init?: RequestInit) => {
    calls += 1;
    return Response.json({ access_token: "refreshed-access", expires_in: 3600 });
  }) as typeof fetch;
  try {
    const refreshed = await refreshPiCredential({
      access: "old-access", refresh: "stored-refresh", expires: 0, dpopKey: privateJwk,
      clientId: PI_GOOGLE_AI_ULTRA_CLIENT.clientId,
      refreshExpires: Date.now() - 1,
    });
    expect(refreshed.access).toBe("refreshed-access");
    expect(calls).toBe(1);
  } finally {
    globalThis.fetch = original;
  }
});

test("a refresh clears the grant only for a 400 invalid_grant or unauthorized_client", async () => {
  const { privateJwk } = await generateDpopKey();
  const original = globalThis.fetch;
  const respond = (status: number, error: string) =>
    (async (_input: string | URL | Request, _init?: RequestInit) =>
      Response.json({ error }, { status })) as typeof fetch;
  const attempt = async () => (await refreshPiCredential({
    access: "old-access", refresh: "stored-refresh", expires: 0, dpopKey: privateJwk,
    clientId: PI_GOOGLE_AI_ULTRA_CLIENT.clientId,
  }).then(() => undefined, cause => cause)) as { code?: string; definitive?: boolean };
  try {
    globalThis.fetch = respond(400, "invalid_grant");
    expect(await attempt()).toMatchObject({ code: "invalid_grant", definitive: true });
    globalThis.fetch = respond(500, "invalid_grant");
    expect(await attempt()).toMatchObject({ code: "invalid_grant", definitive: false });
    globalThis.fetch = respond(400, "invalid_scope");
    expect(await attempt()).toMatchObject({ code: "invalid_scope", definitive: false });
  } finally {
    globalThis.fetch = original;
  }
});

test("Effort values reach the wire in pi's lowercase form", () => {
  const options = { thinkingLevel: "XHIGH", maxTokens: 65_536 } as unknown as Parameters<typeof buildPiInteractionsRequest>[2];
  const body = buildPiInteractionsRequest(model, conversation(), options);
  expect(body.generation_config).toEqual({
    thinking_level: "xhigh",
    thinking_summaries: "auto",
    max_output_tokens: 65_536,
  });
  expect(String(Effort.High)).toBe("high");
});
