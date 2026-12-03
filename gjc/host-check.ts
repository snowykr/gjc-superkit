// Installed-CLI integration checks. The default mode is explicitly synthetic.
// --codex uses the installed SDK and inherited official authentication, with
// temporary settings/extensions, no tools, and in-memory transcript storage.
// Standard input carries the installer's destination lifetime lock for this
// no-tool noninteractive protocol; user prompts arrive only as arguments.
import { strict as assert } from "node:assert";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, parse, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { ADDITION_MARKER } from "./behavior.ts";
import { assertDestinationLock } from "./filesystem.ts";
import { assertDedicatedProfile } from "./profile.ts";
import type { BeforeAgentStartEvent, ExtensionAPI, ExtensionContext } from "./index.ts";

/** The installer maps the destination lifetime lock onto inherited stdin (fd 0). */
const INHERITED_LOCK_DESCRIPTOR = 0;

async function runSyntheticCheck(profile: string | undefined): Promise<void> {
  assert(profile && isAbsolute(profile), "Pass the absolute dedicated test agent profile");
  const boundary = await assertDedicatedProfile(profile);
  const artifact = join(profile, "extensions/astra-sol/index.js");
  const digest = createHash("sha256")
    .update(await readFile(artifact))
    .digest("hex");
  const observations: Array<{
    stage: string;
    model: string;
    kind: string;
    tools: string[];
    hashes: string[];
    additions: number;
  }> = [];
  const requests: Array<{
    model: string;
    messages: Array<{ role: string; content: unknown }>;
  }> = [];
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      if (new URL(request.url).pathname === "/observe") {
        observations.push(await request.json());
        return new Response("ok");
      }
      const payload = (await request.json()) as (typeof requests)[number];
      requests.push(payload);
      const chunk = {
        id: "synthetic-port-check",
        object: "chat.completion.chunk",
        created: 0,
        model: payload.model,
        choices: [
          {
            index: 0,
            delta: { role: "assistant", content: "HOST_CHECK_OK" },
            finish_reason: null,
          },
        ],
      };
      const end = {
        ...chunk,
        choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
      };
      return new Response(`data: ${JSON.stringify(chunk)}\n\ndata: ${JSON.stringify(end)}\n\ndata: [DONE]\n\n`, {
        headers: { "Content-Type": "text/event-stream" },
      });
    },
  });
  const base = `http://127.0.0.1:${server.port}`;
  const observer = (stage: string) => `
  gjc.on("before_agent_start", async (event, ctx) => {
    await fetch(base + "/observe", { method: "POST", body: JSON.stringify({
      stage: ${JSON.stringify(stage)}, model: ctx.model?.id, kind: ctx.sessionMetadata?.kind,
      tools: ctx.getActiveTools(),
      hashes: event.systemPrompt.map(block => createHash("sha256").update(block).digest("hex")),
      additions: event.systemPrompt.filter(block => block.startsWith(${JSON.stringify(ADDITION_MARKER)})).length,
    }) });
  });`;
  const prefix = `import { createHash } from "node:crypto";
export default function activate(gjc) {
  const base = process.env.OMP_SUPERKIT_HOST_CHECK_BASE;
  if (!base || new URL(base).hostname !== "127.0.0.1") throw new Error("Local test only");
`;
  const beforeDir = join(profile, "extensions/00-superkit-local-check");
  const afterDir = join(profile, "extensions/zz-superkit-local-check");
  const createdDirs: string[] = [];
  const workspace = await mkdtemp(join(tmpdir(), "superkit-gjc-host-"));
  try {
    // Exclusive directory creation: never replace an existing extension.
    for (const directory of [beforeDir, afterDir]) {
      await mkdir(directory);
      createdDirs.push(directory);
    }
    await writeFile(
      join(beforeDir, "index.ts"),
      prefix +
        `
  gjc.registerProvider("superkit-synthetic", {
    baseUrl: base + "/v1", apiKey: "local-test-only", api: "openai-completions",
    models: ["gpt-6.2-astra", "gpt-6.2-sol", "gpt-6.1-sol"].map(id => ({
      id, name: id, reasoning: false, input: ["text"], contextWindow: 131072, maxTokens: 1024,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    })),
  });` +
        observer("before") +
        "\n}\n",
    );
    await writeFile(join(afterDir, "index.ts"), prefix + observer("after") + "\n}\n");
    for (const model of ["gpt-6.2-astra", "gpt-6.2-sol", "gpt-6.1-sol"]) {
      const child: Bun.Subprocess<"ignore", "pipe", "pipe"> = Bun.spawn(
        [
          "gjc",
          "--model",
          `superkit-synthetic/${model}`,
          "--thinking",
          "off",
          "--print",
          "--no-session",
          "--no-mcp",
          "--no-lsp",
          "--no-title",
          "--tools",
          "read,todo_write",
          "--append-system-prompt",
          "PORT_CUSTOM_PROMPT_PRESERVED",
          "No tools. Reply HOST_CHECK_OK.",
        ],
        {
          cwd: workspace,
          env: {
            ...process.env,
            GJC_CODING_AGENT_DIR: profile,
            OMP_SUPERKIT_HOST_CHECK_BASE: base,
          },
          stdout: "pipe",
          stderr: "pipe",
        },
      );
      const timer = setTimeout(() => child.kill(), 60000);
      const [stdout, stderr, exit]: [string, string, number] = await Promise.all([
        new Response(child.stdout).text(),
        new Response(child.stderr).text(),
        child.exited,
      ]);
      clearTimeout(timer);
      assert.equal(exit, 0, `Installed CLI failed for synthetic ${model}; stderr length=${stderr.length}`);
      assert(!stderr.trim(), `Installed CLI emitted diagnostics for synthetic ${model}; inspect before acceptance`);
      assert(stdout.includes("HOST_CHECK_OK"), "Missing synthetic response");
      const pair = observations.filter(observation => observation.model === model);
      assert.equal(pair.length, 2, "Expected both installed lifecycle probes");
      const [before, after] = pair;
      assert.equal(before?.stage, "before");
      assert.equal(after?.stage, "after");
      assert.equal(after.kind, "main");
      assert(after.tools.includes("read"), "Real context must expose enabled read tool");
      const target = model !== "gpt-6.1-sol";
      assert.equal(before.additions, 0);
      assert.equal(after.additions, target ? 1 : 0);
      assert.deepEqual(after.hashes.slice(0, before.hashes.length), before.hashes, "Incoming host blocks changed");
      assert.equal(after.hashes.length, before.hashes.length + (target ? 1 : 0));
      const wire = requests.find(request => request.model === model);
      assert(wire, "CLI did not reach loopback fixture");
      const system = JSON.stringify(wire.messages.filter(message => ["system", "developer"].includes(message.role)));
      for (const mandatory of [
        "<routing>",
        "<repo-safety>",
        "<completion-contract>",
        "[PROJECT]",
        "PORT_CUSTOM_PROMPT_PRESERVED",
      ]) {
        assert(system.includes(mandatory), `Missing preserved host/custom material: ${mandatory}`);
      }
      assert.equal(system.includes(ADDITION_MARKER), target);
      console.log(
        JSON.stringify({
          synthetic: true,
          model,
          exit,
          preservedBlocks: before.hashes.length,
          additions: after.additions,
          activeTools: after.tools,
        }),
      );
    }
    console.log(
      JSON.stringify({
        installedArtifact: artifact,
        sha256: digest,
        boundary,
        actualProviderInference: false,
      }),
    );
  } finally {
    const cleanups = await Promise.allSettled([
      Promise.resolve().then(() => server.stop(true)),
      ...createdDirs.map(directory => rm(directory, { recursive: true })),
      rm(workspace, { recursive: true }),
    ]);
    const failures = cleanups.filter(result => result.status === "rejected");
    if (failures.length) {
      throw new AggregateError(
        failures.map(result => result.reason),
        "Local harness cleanup failed",
      );
    }
  }
}

export function codexModelId(value: string): string {
  assert(["gpt-6.2-astra", "gpt-6.2-sol"].includes(value), "Select exactly gpt-6.2-astra or gpt-6.2-sol");
  return value;
}

/** Derive the destination root from the exact installed `<root>/adapter/index.js` entry. */
export function installedDestinationRoot(artifact: string): string {
  assert(
    isAbsolute(artifact) && resolve(artifact) === artifact,
    "Installed adapter entry must be an exact absolute path",
  );
  assert(
    basename(artifact) === "index.js" && basename(dirname(artifact)) === "adapter",
    "Installed adapter entry must be <root>/adapter/index.js",
  );
  const root = dirname(dirname(artifact));
  assert(root !== parse(root).root, "Installed adapter entry must not sit directly at a filesystem root");
  return root;
}

export const CODEX_SMOKE_PROMPT = "Do not use tools or change files. Reply with exactly ASTRA_SOL_SMOKE_OK.";

/**
 * Reject an explicitly supplied empty/whitespace-only prompt before any auth,
 * artifact, or provider work. An absent prompt keeps the supported smoke mode;
 * a valid prompt is returned unchanged so its internal spacing is preserved.
 */
export function validateCodexPrompt(prompt: string | undefined): string | undefined {
  if (prompt === undefined) return undefined;
  assert(prompt.trim().length > 0, "Refusing an explicit empty or whitespace-only --prompt");
  return prompt;
}

/** Choose the single-turn custom prompt or the supported two-turn smoke mode. */
export function codexPromptMode(prompt: string | undefined): { prompt: string; turns: number } {
  const supplied = validateCodexPrompt(prompt);
  return supplied === undefined
    ? { prompt: CODEX_SMOKE_PROMPT, turns: 2 }
    : { prompt: supplied, turns: 1 };
}

/** Inspect only system text in memory; never persist payloads, headers or identifiers. */
export function summarizeCodexPayload(payload: unknown, baseline: readonly string[]) {
  const body = payload as {
    instructions?: unknown;
    input?: Array<{ role?: string; content?: unknown }>;
  };
  const blocks: string[] = [];
  if (typeof body?.instructions === "string") blocks.push(body.instructions);
  for (const item of Array.isArray(body?.input) ? body.input : []) {
    if (!["system", "developer"].includes(item.role ?? "")) continue;
    if (typeof item.content === "string") blocks.push(item.content);
    else if (Array.isArray(item.content)) {
      for (const part of item.content) {
        if (part && typeof part.text === "string") blocks.push(part.text);
      }
    }
  }
  const text = blocks.join("\n\n");
  return {
    additions: text.split(ADDITION_MARKER).length - 1,
    preservedBaseline: baseline.length > 0 && baseline.every(block => text.includes(block)),
    systemTextSha256: createHash("sha256").update(text).digest("hex"),
  };
}

type AuthHandle = { close(): void; hasAuth(provider: string): boolean };
type SettingsHandle = { close(): Promise<void> };
type ModelIdentity = { id: string; provider: string; api: string };
type ProbeAPI = ExtensionAPI & {
  on(event: "before_provider_request", handler: (event: { payload: unknown }) => void): void;
  on(event: "after_provider_response", handler: () => void): void;
};
interface InstalledSDK {
  VERSION: string;
  initializeExtensions(
    session: unknown,
    options: {
      reportSendError(): void;
      reportRuntimeError(): void;
    },
  ): Promise<void>;
  discoverAuthStorage(profile: string): Promise<AuthHandle>;
  Settings: { isolated(settings?: Record<string, unknown>): SettingsHandle };
  ModelRegistry: new (
    auth: AuthHandle,
    path: string,
    settings: SettingsHandle,
    options: Record<string, unknown>,
  ) => {
    find(provider: string, id: string): ModelIdentity | undefined;
    dispose(): void;
  };
  SessionManager: { inMemory(cwd: string): unknown };
  createAgentSession(options: Record<string, unknown>): Promise<{
    session: {
      prompt(text: string): Promise<void>;
      dispose(): Promise<void>;
      model?: ModelIdentity;
      messages: Array<{
        role: string;
        provider?: string;
        model?: string;
        stopReason?: string;
        errorMessage?: string;
        content?: Array<{ type: string; text?: string }>;
      }>;
    };
  }>;
}

/** Called only inside the installed CLI's supported extension-factory SDK export. */
export async function runInstalledCodex(
  sdk: InstalledSDK,
  input?: {
    receipt: string;
    authProfile: string;
    artifact: string;
    modelId: string;
    prompt?: string;
    /** Trusted helper/test seam; production callers inherit the descriptor on stdin. */
    lockFd?: number;
  },
): Promise<void> {
  const receipt = input?.receipt ?? process.env.OMP_SUPERKIT_CODEX_RECEIPT;
  const authProfile = input?.authProfile ?? process.env.OMP_SUPERKIT_AUTH_PROFILE;
  const artifact = input?.artifact ?? process.env.OMP_SUPERKIT_CODEX_ARTIFACT;
  const modelId = codexModelId(input?.modelId ?? process.env.OMP_SUPERKIT_CODEX_MODEL ?? "");
  const requestedPrompt = input?.prompt ?? process.env.OMP_SUPERKIT_CODEX_PROMPT;
  const promptMode = codexPromptMode(requestedPrompt);
  assert(receipt && authProfile && artifact, "Standalone launcher inputs missing");
  assert.equal(sdk.VERSION, "0.22.2", "Refusing an unverified installed SDK version");
  const result: Record<string, unknown> = {
    installedVersion: sdk.VERSION,
    provider: "openai-codex",
    model: modelId,
    behaviorMode: "additive-only",
    actualInference: false,
    stage: "destination-lifetime-lock",
    turns: [],
  };
  let auth: AuthHandle | undefined;
  let registry: InstanceType<InstalledSDK["ModelRegistry"]> | undefined;
  let settings: SettingsHandle | undefined;
  let session: Awaited<ReturnType<InstalledSDK["createAgentSession"]>>["session"] | undefined;
  try {
    // The borrowed descriptor is never reopened, closed or unlocked here: the
    // inherited OFD keeps the destination lock held through worker cleanup.
    await assertDestinationLock(
      installedDestinationRoot(artifact),
      input?.lockFd ?? INHERITED_LOCK_DESCRIPTOR,
    );
    // The inherited official profile is used ONLY by the official auth resolver.
    // Settings, extension discovery, artifacts and transcript storage stay isolated.
    result.stage = "official-auth-resolution";
    auth = await sdk.discoverAuthStorage(authProfile);
    result.targetAuthAvailable = auth.hasAuth("openai-codex");
    result.stage = "target-catalog-lookup";
    settings = sdk.Settings.isolated();
    registry = new sdk.ModelRegistry(auth, join(process.cwd(), "isolated-models.yml"), settings, {
      agentDir: process.env.GJC_CODING_AGENT_DIR,
      automaticRefresh: false,
    });
    const model = registry.find("openai-codex", modelId);
    assert(
      model && model.id === modelId && model.provider === "openai-codex",
      "Exact target absent from installed catalog",
    );
    result.api = model.api;
    const install = (await import(pathToFileURL(artifact).href)).default as (api: ExtensionAPI) => void;
    let baseline: string[] = [];
    let turn: Record<string, unknown> = {};
    const turns = result.turns as Array<Record<string, unknown>>;
    const extension = (api: ProbeAPI) => {
      api.on("before_agent_start", (event: BeforeAgentStartEvent, ctx: ExtensionContext) => {
        baseline = [...event.systemPrompt];
        turn = {
          provider: "openai-codex",
          model: ctx.model?.id,
          role: ctx.sessionMetadata?.kind,
          beforeHashes: baseline.map(block => createHash("sha256").update(block).digest("hex")),
          beforeAdditions: baseline.filter(block => block.includes(ADDITION_MARKER)).length,
          tools: ctx.getActiveTools(),
          requests: 0,
          responses: 0,
        };
        turns.push(turn);
        assert.equal(turn.model, modelId);
        assert.equal(turn.role, "main");
        assert.deepEqual(turn.tools, [], "No work tools may be exposed by this standalone harness");
        return undefined;
      });
      install(api);
      api.on("before_agent_start", (event: BeforeAgentStartEvent) => {
        turn.afterHashes = event.systemPrompt.map(block => createHash("sha256").update(block).digest("hex"));
        turn.afterAdditions = event.systemPrompt.filter(block => block.startsWith(ADDITION_MARKER)).length;
        turn.preservedBaseline =
          baseline.every((block, index) => event.systemPrompt[index] === block) &&
          event.systemPrompt.length === baseline.length + 1;
        assert.equal(turn.beforeAdditions, 0);
        assert.equal(turn.afterAdditions, 1);
        assert.equal(turn.preservedBaseline, true);
        return undefined;
      });
      api.on("before_provider_request", event => {
        turn.requests = Number(turn.requests) + 1;
        const wire = summarizeCodexPayload(event.payload, baseline);
        turn.wire = wire;
        // Observation only: never return or alter the provider payload.
      });
      api.on("after_provider_response", () => {
        turn.responses = Number(turn.responses) + 1;
      });
    };
    result.stage = "isolated-session-startup";
    ({ session } = await sdk.createAgentSession({
      cwd: process.cwd(),
      agentDir: process.env.GJC_CODING_AGENT_DIR,
      profileAuthority: "custom",
      authStorage: auth,
      modelRegistry: registry,
      settings,
      model,
      modelPattern: `openai-codex/${modelId}`,
      thinkingLevel: "low",
      sessionManager: sdk.SessionManager.inMemory(process.cwd()),
      extensions: [extension],
      disableExtensionDiscovery: true,
      contextFiles: [],
      skills: [],
      rules: [],
      customTools: [],
      toolNames: [],
      enableMcpAutoload: false,
      enableLsp: false,
      skipPythonPreflight: true,
      deferOptionalModelRefresh: true,
      deferMemoryBackendStartup: true,
      notificationHostModeSupported: false,
      sdkHostModeSupported: false,
      hasUI: false,
    }));
    result.sessionTargetResolved = session.model?.provider === "openai-codex" && session.model?.id === modelId;
    assert(result.sessionTargetResolved, "Exact target session was not resolved");
    result.stage = "extension-runtime-initialization";
    let hookErrors = 0;
    await sdk.initializeExtensions(session, {
      reportSendError: () => {
        hookErrors += 1;
      },
      reportRuntimeError: () => {
        hookErrors += 1;
      },
    });
    result.stage = "provider-inference";
    for (let index = 0; index < promptMode.turns; index++) {
      await session.prompt(promptMode.prompt);
      const last = session.messages.filter(message => message.role === "assistant").at(-1);
      turn.hookErrors = hookErrors;
      turn.stopReason = last?.stopReason;
      if (last?.errorMessage)
        turn.providerFailure = {
          unauthorized: /401|unauthorized|invalid.*token/i.test(last.errorMessage),
          rateLimited: /429|rate.limit|quota/i.test(last.errorMessage),
          unsupportedModel: /model.*(?:not found|not supported|not exist)/i.test(last.errorMessage),
          networkFailure: /fetch|connect|timeout|network/i.test(last.errorMessage),
        };
      const output: string | undefined = last?.content
        ?.filter(part => part.type === "text")
        .map(part => part.text ?? "")
        .join("")
        .trim();
      turn.assistantIdentityMatches = last?.provider === "openai-codex" && last?.model === modelId;
      turn.output = output;
      assert.equal(hookErrors, 0, "Extension runtime reported hook errors");
      assert(last && last.stopReason !== "error" && output, "Target did not return assistant output");
      assert(!last.content?.some(part => part.type === "toolCall"), "Unexpected tool call in no-tool session");
      assert.equal(turn.assistantIdentityMatches, true, "Returned assistant model differs from the exact target");
      // after_provider_response observes HTTP response metadata, not every
      // transport. A completed provider assistant stream is required regardless.
      assert(Number(turn.requests) > 0, "Provider request observation missing");
      const wire = turn.wire as ReturnType<typeof summarizeCodexPayload>;
      assert(
        wire?.additions === 1 && wire.preservedBaseline,
        "Wire prompt did not preserve the installed addition/baseline",
      );
      if (requestedPrompt === undefined) assert.equal(output, "ASTRA_SOL_SMOKE_OK");
      turn.output = output;
      turn.stopReason = last.stopReason;
    }
    result.actualInference = true;
    result.stage = "completed";
  } catch (error) {
    // No raw SDK/provider error strings: they may contain auth or account metadata.
    const message = error instanceof Error ? error.message : "";
    result.failure = {
      name: error instanceof Error ? error.name : "UnknownError",
      missingApiKey: /No API key|no usable credentials/i.test(message),
      exactTargetUnresolved: /Exact target/.test(message),
      assertion: (error as { code?: string })?.code === "ERR_ASSERTION",
    };
  } finally {
    const cleanups = await Promise.allSettled([Promise.resolve().then(() => session?.dispose())]);
    try {
      registry?.dispose();
    } catch {
      cleanups.push({ status: "rejected", reason: "registry-dispose" });
    }
    try {
      await settings?.close();
    } catch {
      cleanups.push({ status: "rejected", reason: "settings-close" });
    }
    try {
      auth?.close();
    } catch {
      cleanups.push({ status: "rejected", reason: "auth-close" });
    }
    result.cleanupSucceeded = cleanups.every(item => item.status === "fulfilled");
    await writeFile(receipt, JSON.stringify(result, null, 2) + "\n", {
      flag: "wx",
    });
  }
}

async function launchCodex(modelId: string, prompt?: string): Promise<void> {
  codexModelId(modelId);
  // Validate an explicitly supplied prompt before reading auth/artifact environment.
  const validatedPrompt = validateCodexPrompt(prompt);
  const authProfile = process.env.GJC_CODING_AGENT_DIR;
  assert(
    authProfile && isAbsolute(authProfile),
    "Run from the ordinary authorized GJC environment with its inherited profile selector",
  );
  // Explicit artifact path avoids deriving any auth or default-profile storage path.
  const installedEntry = process.env.OMP_SUPERKIT_INSTALLED_ENTRY;
  assert(
    installedEntry && isAbsolute(installedEntry),
    "Set OMP_SUPERKIT_INSTALLED_ENTRY to the installed adapter index.js",
  );
  assert(await Bun.file(installedEntry).exists(), "Installed adapter entry missing");
  // Validate the installer's inherited descriptor against that exact artifact
  // destination before creating probes or spawning protected work.
  await assertDestinationLock(installedDestinationRoot(installedEntry), INHERITED_LOCK_DESCRIPTOR);
  const workspace = await mkdtemp(join(tmpdir(), "superkit-codex-"));
  const profile = join(workspace, "agent");
  const probe = join(profile, "extensions/standalone-sdk");
  const receipt = join(workspace, "result.json");
  try {
    await mkdir(probe, { recursive: true });
    await writeFile(
      join(probe, "index.ts"),
      `import { runInstalledCodex } from ${JSON.stringify(pathToFileURL(import.meta.path).href)};
export default async function activate(gjc) {
  await runInstalledCodex(gjc.pi);
  // This dedicated launcher owns the process; SDK session cleanup has finished.
  process.exit(0);
}\n`,
    );
    const child = Bun.spawn(
      [
        "gjc",
        "--model",
        `openai-codex/${modelId}`,
        "--print",
        "--no-session",
        "--no-mcp",
        "--no-lsp",
        "--no-title",
        "--no-tools",
        "Standalone SDK bootstrap only; do not run this outer prompt.",
      ],
      {
        cwd: workspace,
        env: {
          ...process.env,
          GJC_CODING_AGENT_DIR: profile,
          OMP_SUPERKIT_AUTH_PROFILE: authProfile,
          OMP_SUPERKIT_CODEX_RECEIPT: receipt,
          OMP_SUPERKIT_CODEX_ARTIFACT: installedEntry,
          OMP_SUPERKIT_CODEX_MODEL: modelId,
          OMP_SUPERKIT_CODEX_PROMPT: validatedPrompt,
        },
        // Explicitly hand the verified lock OFD to the worker; both spawns
        // preserve the same open-file description until the worker exits.
        stdin: INHERITED_LOCK_DESCRIPTOR,
        stdout: "pipe",
        stderr: "pipe",
      },
    );
    const timer = setTimeout(() => child.kill(), 180000);
    const [stdout, stderr, exit] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
    clearTimeout(timer);
    assert(
      await Bun.file(receipt).exists(),
      `Installed SDK bootstrap did not return evidence (exit=${exit}, diagnostics=${Boolean(stderr.trim() || stdout.trim())})`,
    );
    const result = await Bun.file(receipt).json();
    result.bootstrapExit = exit;
    result.bootstrapDiagnosticsPresent = Boolean(stderr.trim() || stdout.trim());
    result.installedEntrySha256 = createHash("sha256")
      .update(await readFile(installedEntry))
      .digest("hex");
    console.log(JSON.stringify(result, null, 2));
    assert(
      result.actualInference === true && result.cleanupSucceeded === true && exit === 0,
      "Actual Codex validation failed; see non-secret stage receipt",
    );
  } finally {
    await rm(workspace, { recursive: true });
  }
}

if (import.meta.main) {
  if (process.argv[2] === "--codex") await launchCodex(process.argv[3] ?? "", process.argv[4]);
  else await runSyntheticCheck(process.argv[2]);
}
