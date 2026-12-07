import installPreset from "../../index";

export const provider = "omp-code-mode-probe";
export const googleProvider = "omp-code-mode-google-probe";
export const geminiModel = "gemini-3.5-flash";
export const geminiAlias = "localGeMiNiPreview";
// Representative model families on the same OpenAI-compatible transport.
export const models = ["gpt-6.1-sol", "claude-haiku-5.5", "kimi-k3", geminiAlias, "grok-4.5"];
export const localApiKey = "local-test-only";
export const directProbeNames = ["defined", "undefine", "result_attach"] as const;
export const bridgeProbe = {
  name: "code-mode-probe",
  label: "Code-mode bridge probe",
  loadMode: "essential",
  description: "Return the supplied value to verify native bridge tool-name dispatch.",
  parameters: { type: "object", properties: { value: { type: "string" } }, required: ["value"] },
  async execute(_toolCallId: string, { value }: { value: string }) {
    return { content: [{ type: "text" as const, text: value }], details: { value } };
  },
};
export const mountedProbe = {
  ...bridgeProbe,
  name: "code-mode-mounted-probe",
  loadMode: "discoverable",
  description: "Return the supplied value from the discoverable native command.",
};
export interface WireTool {
  type: string;
  function: { name: string; description?: string; parameters: Record<string, unknown> };
}
export interface GoogleTool {
  readonly functionDeclarations: readonly {
    readonly name: string;
    readonly description?: string;
    readonly parametersJsonSchema: Record<string, unknown>;
  }[];
}
export interface Observation {
  stage: "agent" | "provider";
  phase: "before" | "after";
  model: string;
  activeTools: string[];
  tools?: WireTool[];
  googleTools?: GoogleTool[];
  blocks?: string[];
}
interface Context { model?: { provider?: string; id: string } }
interface FixtureApi {
  registerProvider(name: string, config: unknown): void;
  registerTool(config: unknown): void;
  on(event: "before_agent_start", handler: (event: { systemPrompt: string[] }, ctx: Context) => Promise<void>): void;
  on(event: "before_provider_request", handler: (event: { payload: unknown }, ctx: Context) => Promise<void>): void;
}

// Observe the full package; do not replace tools, prompts, execution or activation.
export default async function codeModeFixture(api: Parameters<typeof installPreset>[0] & FixtureApi): Promise<void> {
  const base = process.env.OMP_CODE_MODE_PROBE_BASE;
  if (!base) throw new Error("Code-mode probe requires its loopback provider");
  const url = new URL(base);
  if (url.protocol !== "http:" || url.hostname !== "127.0.0.1" || !url.port ||
    url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw new Error("Code-mode probe refuses a non-loopback provider");
  }
  api.registerTool(bridgeProbe);
  api.registerTool(mountedProbe);
  for (const name of directProbeNames) api.registerTool({ ...bridgeProbe, name });
  function modelDefinitions(ids: readonly string[]) {
    return ids.map(id => ({
      id, name: id, reasoning: false, input: ["text"], contextWindow: 131072, maxTokens: 1024,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    }));
  }
  api.registerProvider(provider, {
    baseUrl: `${base}/v1`, apiKey: localApiKey, api: "openai-completions",
    models: modelDefinitions(models),
  });
  api.registerProvider(googleProvider, {
    baseUrl: `${base}/v1beta`, apiKey: localApiKey, api: "google-generative-ai",
    models: modelDefinitions([geminiModel]),
  });
  async function observe(stage: Observation["stage"], phase: Observation["phase"], ctx: Context, details: Partial<Observation>): Promise<void> {
    if (ctx.model?.provider !== provider && ctx.model?.provider !== googleProvider) throw new Error("Code-mode probe selected a nonlocal model");
    const observation: Observation = {
      stage, phase, model: ctx.model.id, activeTools: [...api.getActiveTools()], ...details,
    };
    const response = await fetch(`${base}/observe`, { method: "POST", body: JSON.stringify(observation) });
    if (!response.ok) throw new Error(`Code-mode observer failed: ${response.status}`);
  }
  function registerObservers(phase: Observation["phase"]): void {
    const observer: FixtureApi = api;
    observer.on("before_agent_start", async (event, ctx) => {
      await observe("agent", phase, ctx, { blocks: [...event.systemPrompt] });
    });
    observer.on("before_provider_request", async (event, ctx) => {
      if (ctx.model?.provider === googleProvider) {
        const payload = event.payload as { config?: { tools?: GoogleTool[] } };
        if (!Array.isArray(payload.config?.tools)) throw new Error("Code-mode probe requires native Google function declarations");
        await observe("provider", phase, ctx, { googleTools: payload.config.tools });
        return;
      }
      const payload = event.payload as { tools?: WireTool[] };
      if (!Array.isArray(payload.tools)) throw new Error("Code-mode probe requires native chat-completions tools");
      await observe("provider", phase, ctx, { tools: payload.tools });
    });
  }
  registerObservers("before");
  await installPreset(api);
  registerObservers("after");
}
