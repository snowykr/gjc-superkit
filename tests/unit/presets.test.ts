import { describe, expect, test } from "bun:test";
import { renderPreset } from "../../src/request/presets";
import { buildPreset, presetNames } from "../../prompts/models/catalog.js";
import { APP_UNRUN_CHECK_RULE, SPECIALIST_VERIFICATION, UNRUN_CHECK_RULE } from "../../prompts/models/shared-prompt.js";

const toolNames = ["eval", "ask", "task", "bash", "wait", "read", "grep", "glob", "write", "edit", "todo", "web_search"];
const models: Record<string, string> = {
  "gpt-6.2": "gpt-6.2-astra",
  "kimi-k2-6": "kimi-k2.6", "kimi-k2-7": "kimi-for-coding-highspeed", "kimi-k2-8": "kimi-for-coding",
};

describe("local model presets", () => {
  test("non-Claude workers keep their assignment without inheriting parent QA or progress duties", () => {
    for (const name of presetNames.filter(name => !name.startsWith("claude-") && name !== "gpt-5")) {
      const model = { id: models[name] ?? name };
      for (const active of [[], ["read"], toolNames]) {
        const main = renderPreset(model, { surface: "app", toolNames: active })!.prompt;
        const child = renderPreset(model, { surface: "app", toolNames: active, subagent: true })!.prompt;
        expect({ name, hasMainVerification: main.includes(APP_UNRUN_CHECK_RULE) }).toEqual({ name, hasMainVerification: true });
        expect(child).toContain(SPECIALIST_VERIFICATION);
        expect(child).toContain("## Specialist Reply");
        expect(child).not.toMatch(/worker's Manual QA Gate|Handoff moments:|At a handoff -|you have personally used the deliverable|diagnostics on every changed file/i);
        for (const prompt of [main, child]) {
          expect(prompt.includes("native `wait` guidance")).toBe(active.includes("wait"));
          expect(prompt).not.toMatch(/Block only on a call that finishes within a reply|name it only when no other evidence|use the `grep` tool for filenames/i);
        }
      }
    }
    const dormant = buildPreset("gpt-5", { surface: "app", selectedTools: [] })!.prompt;
    expect(dormant).not.toMatch(/answer anything|no refusals/i);
    expect(dormant).toContain(APP_UNRUN_CHECK_RULE);
  });

  test("catalog renders preserve model routing and OMP tool transport across surfaces and capabilities", () => {
    for (const name of presetNames) {
      for (const surface of ["terminal", "app"] as const) {
        for (const activeTools of [toolNames, toolNames.filter(tool => tool !== "eval"), []]) {
          // GPT-6.2 has its own complete body outside the shared catalog.
          const base = name === "gpt-6.2" ? undefined : buildPreset(name, { surface, selectedTools: activeTools });
          if (name !== "gpt-6.2") {
            expect(base?.name).toBe(name);
            expect(base?.prompt).not.toMatch(/\$\{|\bundefined\b|\[object Object\]/);
            expect(base?.prompt).not.toMatch(/\bparallel\(thunks\)/);
          }
          // Generic GPT-5 is not automatically selected.
          if (name === "gpt-5") continue;
          const rendered = renderPreset({ id: models[name] ?? name }, { surface, toolNames: activeTools });
          expect(rendered?.name).toBe(name);
          expect(rendered?.prompt).not.toMatch(/\$\{|\bundefined\b|\[object Object\]/);
          expect(rendered?.prompt).not.toMatch(/request_user_input|ask_user_question|wait_for_answer|waitForAnswer|`(?:tool\.)?monitor(?:`|\()|--print/);
          expect(rendered?.prompt).not.toMatch(/<workstation>|<context_files>|<skills>/);
          const prompt = rendered!.prompt;
          const claude = name.startsWith("claude-");
          if (base && !claude) {
            const moments = base.prompt.match(/^(?:A handoff is|Handoff moments:|At a handoff -)[^\n]+/m)?.[0];
            expect(moments).toBeDefined();
            expect(prompt).toContain(moments!.replace("one short block:", "one short update:").replace("then open with one block:", "then give one short update:"));
          }
          expect(prompt).toContain("Briefly connect the outcome so far to the user's requested result");
          expect(prompt).toContain("execute any stated next action in the same response with tool calls");
          expect(prompt.includes("after each tool wave that changes what you know")).toBe(
            claude
              ? ["claude-fable-5-1", "claude-fable-5-2", "claude-opus-5-5"].includes(name)
              : (base?.prompt.includes("after each tool wave that changes what you know") ?? false),
          );
          expect(prompt).not.toMatch(/Ask: \[|You need: \[|Now: \[|Next: \[|Now and Next are todo labels verbatim/);
          if (name === "gpt-6-astra") {
            const writing = prompt.match(/## Writing\n\n([\s\S]*?)(?=\n\n## Reporting)/)?.[1];
            expect(writing).toContain("Avoid section headings and redundant concluding summaries.");
            expect(writing).toContain("State intended actions directly; omit unsolicited descriptions of what you will not do, what stays unchanged, or how you will categorize results.");
          }
          if (surface === "terminal" && !name.startsWith("kimi-k2-")) {
            expect(prompt).toContain("Open a new request with one short routing line");
            expect(prompt).toContain("the intended work, and the observable stop condition");
            expect(prompt).toContain("On continuation or confirmation turns, keep the settled scope and act without repeating the opening");
            expect(prompt).not.toMatch(/Open every turn|I read this as \[intent\]/);
          } else {
            expect(prompt.includes("I read this as [intent]")).toBe(base?.prompt.includes("I read this as [intent]") ?? false);
            expect(prompt).not.toContain("On continuation or confirmation turns");
          }
        }
      }
    }
  });

  test("Claude assembles distinct profiles with independent question, wait, delegation and todo capabilities", () => {
    const names = presetNames.filter(name => name.startsWith("claude-"));
    const appCaveat = APP_UNRUN_CHECK_RULE.slice(UNRUN_CHECK_RULE.length).trim();
    for (const surface of ["terminal", "app"] as const) {
      for (const subagent of [false, true]) {
        for (const activeTools of [[], ["read", "grep"], ["ask"], ["wait"], ["ask", "wait"], ["task"], ["todo"], toolNames]) {
          const prompts = new Set<string>();
          for (const name of names) {
            const preset = renderPreset({ id: name }, { surface, subagent, toolNames: activeTools });
            const assembled = buildPreset(name, { surface, subagent, selectedTools: activeTools });
            expect(preset).toEqual(assembled);
            expect(preset?.name).toBe(name);
            if (!preset) throw new Error(`Expected Claude preset: ${name}`);
            const { prompt } = preset;
            prompts.add(prompt);
            const routedTools = new Set(Array.from(prompt.matchAll(/`(ask|wait|task|todo)`/g), match => match[1]));
            expect(routedTools).toEqual(new Set(activeTools.filter(tool =>
              tool === "ask" || tool === "wait" || (!subagent && (tool === "task" || tool === "todo")),
            )));
            expect(prompt.includes("### Test Discipline")).toBe(!subagent);
            expect(prompt.includes("\n### Opening\n")).toBe(!subagent && surface === "terminal");
            expect(prompt.includes("\n## Replies\n")).toBe(!subagent);
            expect(prompt.includes("\n## Specialist Reply\n")).toBe(subagent);
            expect(prompt).toContain(surface === "app" ? APP_UNRUN_CHECK_RULE : UNRUN_CHECK_RULE);
            expect(prompt.includes(appCaveat)).toBe(surface === "app");
          }
          expect(prompts.size).toBe(names.length);
        }
      }
    }
  });

  test("Grok 4.6 routes opinions and bare symptoms to an answer, not implementation or an approval wait", () => {
    const id = "grok-4.6";
    for (const surface of ["terminal", "app"] as const) {
      const prompts = [
        buildPreset(id, { surface, selectedTools: toolNames })?.prompt,
        renderPreset({ id }, { surface, toolNames })?.prompt,
      ];
      for (const prompt of prompts) {
        const routes = prompt?.match(/^-[^\n]+/gm) ?? [];
        for (const readOnly of ["I'm seeing error Y", "what do you think about X?"]) {
          const route = routes.find(line => line.includes(readOnly));
          expect(route).toMatch(/\b(?:end|final)\b.*\b(?:answer|findings)\b/);
          expect(route).toMatch(/\bwithout (?:edits|editing)\b.*\bwaiting for approval\b/);
        }
        const route = routes.find(line => line.includes("could you fix Y?"));
        expect(route).toMatch(/\bimplement\b.*\bauthorized change\b/);
      }
    }
  });

  test("Kimi K3.1 does not route a worker's questions to the user even when ask is exposed", () => {
    const id = "kimi-k3-1";
    const withoutAsk = ["eval", "read"];
    const withAsk = [...withoutAsk, "ask"];
    for (const surface of ["terminal", "app"] as const) {
      const main = renderPreset({ id }, { surface, toolNames: withAsk });
      const child = renderPreset({ id }, { surface, toolNames: withAsk, subagent: true });
      const childWithoutAsk = renderPreset({ id }, { surface, toolNames: withoutAsk, subagent: true });
      const catalogChild = buildPreset(id, { surface, selectedTools: withAsk, subagent: true });

      expect(main?.prompt).toContain("`ask`");
      expect(child?.name).toBe(id);
      expect(child).toEqual(childWithoutAsk);
      for (const prompt of [child?.prompt, catalogChild?.prompt]) {
        expect(prompt).not.toMatch(/`ask`|\b(?:ask|wait|pause)\b[^.\n]*\b(?:requires the user|end the turn)\b/i);
      }
    }
  });

  test("original ordering, aliases and version boundaries drive selection", () => {
    const cases: [string, string | undefined][] = [
      ["openai/gpt-6-astra", "gpt-6-astra"], ["gpt-6.1-sol", "gpt-6-astra"], ["gpt-61-luna", "gpt-6-astra"],
      ["openai/gpt-6.2-sol", "gpt-6.2"], ["gpt-62-astra-fast", "gpt-6.2"],
      ["gpt-6.2-luna", "gpt-6-astra"], ["gpt-6.20-sol", "gpt-6-astra"], ["gpt-6.2", undefined],
      ["gpt-6-astra-extra", "gpt-6-astra"], ["gpt-6-astral", undefined], ["gpt-6", undefined], ["gpt-7-astra", undefined],
      ["gpt-5.3", "gpt-5.3-codex"], ["gpt-5", undefined], ["gpt-5.7", undefined],
      ["swe-2-max", "kimi-k3"], ["swe-2-maximum", undefined], ["k3", "kimi-k3"],
      ["k3.1-pro", "kimi-k3-1"], ["kimi-k3.1-pro-highspeed", "kimi-k3-1"], ["k3p1", "kimi-k3-1"],
      ["kimi-k2p8", "kimi-k2-8"], ["kimi-k2.80", undefined],
      ["claude-fable-5.2", "claude-fable-5-2"], ["anthropic/claude-mythos-5-2", "claude-fable-5-2"],
      ["claude-fable-5-2-20261109", "claude-fable-5-2"], ["claude-fable-5-20261109", "claude-fable-5"],
      ["claude-fable-5.20", "claude-fable-5"], ["claude-fable-5.5", "claude-fable-5"],
      ["claude-fable-5.1", "claude-fable-5-1"], ["claude-fable-5", "claude-fable-5"],
      ["claude-mythos-5.1", "claude-fable-5-1"], ["claude-opus-5.5", "claude-opus-5-5"],
      ["claude-haiku-5.5", "claude-haiku-5-5"], ["anthropic/claude-haiku-5-5", "claude-haiku-5-5"],
      ["claude-haiku-4-5", undefined],
      ["deepseek-v4-flash-0731", "deepseek-v4-flash-0731"], ["deepseek-flash", "deepseek-v4-1-flash"],
      ["grok-4.70", undefined], ["glm-5.30", undefined], ["llama-4", undefined],
    ];
    for (const [id, name] of cases) expect(renderPreset({ id }, { surface: "terminal", toolNames })?.name).toBe(name);
    expect(renderPreset({ id: "opaque", name: "GPT 6.1 Luna" }, { surface: "app", toolNames })?.name).toBe("gpt-6-astra");
    expect(renderPreset({ id: "opaque", name: "GPT 6.2 Sol" }, { surface: "app", toolNames })?.name).toBe("gpt-6.2");
    expect(renderPreset({ id: "opaque", name: "gpt-5.6" }, { surface: "app", toolNames })?.name).toBe("gpt-5.6");
  });

  test("GPT profiles leave eval transport to the host while retaining action and evidence contracts", () => {
    const gptModels = [
      ...presetNames.filter(name => name.startsWith("gpt-") && name !== "gpt-5").map(name => ({ id: models[name] ?? name })),
      { id: "openai/gpt-6.1-sol", provider: "openrouter" },
      { id: "opaque", name: "GPT 6.1 Luna", provider: "custom" },
      { id: "openai-codex/gpt-6.1-terra" },
    ];
    for (const model of gptModels) {
      for (const surface of ["terminal", "app"] as const) {
        for (const subagent of [false, true]) {
          for (const activeTools of [toolNames, toolNames.filter(tool => tool !== "eval"), ["eval"], []]) {
            const rendered = renderPreset(model, { surface, toolNames: activeTools, subagent });
            expect(rendered?.name.startsWith("gpt-")).toBe(true);
            const prompt = rendered!.prompt;
            expect(prompt).not.toMatch(/Promise\.all(?:Settled)?|parallel\(thunks\)|code-execution tool/i);
            expect(prompt).not.toMatch(/(?:batch|lookups?)[^\n.]*`eval`|`eval`[^\n.]*multi-call/i);
            expect(prompt).not.toMatch(/(?:skip|use|running) the cell|cell strateg|standalone calls direct|call tools directly instead/i);
            expect(prompt).not.toMatch(/superpower|default to js on Bun|`sh\(\)`/i);
            expect(prompt).toMatch(/edits[^\n.]+approvals[^\n.]+sequential/i);
            expect(prompt).toMatch(/specialized-tool routing/);
            expect(prompt).toMatch(/tool-reported errors[^\n.]+missing or truncated results/);
            expect(prompt).toMatch(/permission or approval denial/i);
            expect(prompt).toMatch(/never (?:suppress|delete|skip)/i);
            expect(prompt).toMatch(/(?:verified fact|evidence-backed|never invent tool output)/i);
          }
        }
      }
    }
  });

  test("GPT keeps visual verification, symbol routing, recovery and pending-job lifecycles", () => {
    const activeTools = [...toolNames, "lsp_goto_definition"];
    for (const id of ["gpt-5.6", "gpt-6.1-sol"]) {
      const prompt = renderPreset({ id }, { surface: "terminal", toolNames: activeTools })!.prompt;
      expect(prompt).toMatch(/(?:render|screenshot)[^\n.]+(?:look|see)/i);
      expect(prompt.split(/[.!?\n]/).some(sentence => /language server/i.test(sentence) && /references|callers/i.test(sentence))).toBe(true);
      expect(prompt).toMatch(/(?:empty|narrow|thin)[^\n.]+(?:alternatives|source)/i);
      expect(prompt).toMatch(/(?:user|sibling) changes/i);
      expect(prompt).toMatch(/(?:validators?|checks|tests)[^\n.]+(?:run|clean|evidence)|run[^\n.]+validator/i);
      if (id === "gpt-6.1-sol") {
        expect(prompt).toMatch(/native `wait` guidance/);
        expect(prompt).not.toMatch(/call native `?wait\b/i);
        expect(prompt).toMatch(/never (?:poll|hold a foreground eval cell)|do not poll/i);
        expect(prompt).toMatch(/(?:existing run|running session)[^\n.]+duplicate/i);
      }
    }
  });

  test("all supported profiles leave execution transport to common tool documentation", () => {
    for (const name of presetNames.filter(name => name !== "gpt-5")) {
      for (const surface of ["terminal", "app"] as const) {
        for (const subagent of [false, true]) {
          for (const activeTools of [toolNames, toolNames.filter(tool => tool !== "eval"), ["eval"], []]) {
            const rendered = renderPreset({ id: models[name] ?? name }, { surface, toolNames: activeTools, subagent });
            expect(rendered?.name).toBe(name);
            const prompt = rendered!.prompt;
            expect(prompt).not.toMatch(/`eval`|Promise\.all(?:Settled)?|parallel\(thunks\)|code-execution tool|`tool\.\*`/i);
            expect(prompt).not.toMatch(/(?:skip|use|running|write) the cell|cell strateg|standalone calls direct|direct tool call|call tools directly instead/i);
            expect(prompt).not.toMatch(/superpower|default to js on Bun|`sh\(\)`|independent (?:tool )?calls[^\n.]*parallel wave/i);
            expect(prompt).not.toMatch(/Before each response,[^\n.]+request every item|one (?:message|response) instead/i);
            expect(prompt).not.toMatch(/Send a step's independent calls in one message/);
            expect(prompt).toContain("Run independent reads, searches, and lookups in parallel.");
            expect(prompt).toMatch(/edits[^\n.]+approvals[^\n.]+sequential/i);
            expect(prompt).toContain("result-dependent calls sequential; inspect each before the next");
            expect(prompt).toMatch(/specialized-tool routing, permissions, and job lifecycles/);
            expect(prompt).toMatch(/call identities, failures, tool-reported errors, and missing or truncated results/);
            expect(prompt).toMatch(/permission or approval denial/i);
            if (activeTools.includes("bash")) {
              expect(prompt).toContain("Sequence bash calls that depend on shell state");
            }
          }
        }
      }
    }
  });

  test("Gemini selects its preset on main and specialist surfaces, not from a provider label alone", () => {
    for (const surface of ["terminal", "app"] as const) {
      for (const subagent of [false, true]) {
        const options = { surface, toolNames, subagent };
        expect(renderPreset({ id: "deployment-42", name: "PreviewGeMiNiPro" }, options)?.name).toBe("gemini-4-argon");
        expect(renderPreset({ id: "gemini-gateway/claude-opus-5.5" }, options)?.name).toBe("claude-opus-5-5");
      }
    }
  });

  test("the Antigravity provider alone does not determine the model preset", () => {
    const options = { surface: "terminal" as const, toolNames };
    for (const [id, expected] of [
      ["claude-opus-5.5", "claude-opus-5-5"], ["gpt-6.1-terra", "gpt-6-astra"],
      ["gemma-4", undefined],
    ] as const) {
      expect(renderPreset({ id, provider: "google-antigravity" }, options)?.name).toBe(expected);
    }
  });

  test("Terra aliases use Astra in main and child sessions without matching neighboring models", () => {
    for (const surface of ["terminal", "app"] as const) {
      for (const subagent of [false, true]) {
        const options = { surface, toolNames, subagent };
        const astra = renderPreset({ id: "gpt-6-astra" }, options);
        expect(astra?.name).toBe("gpt-6-astra");
        for (const id of ["gpt-6.1-terra", "openai/gpt-6.1-terra-fast", "openai-codex/gpt-6.1-terra", "gpt-6-1-terra", "openai-gpt-61-terra"]) {
          expect(renderPreset({ id }, options)).toEqual(astra);
        }
        expect(renderPreset({ id: "opaque", name: "GPT 6.1 Terra" }, options)).toEqual(astra);
        for (const id of ["gpt-6.1-terrarium", "gpt-6.10-terra", "gpt-6.2-terra", "gpt-6-terra"]) {
          expect(renderPreset({ id }, options)).toBeUndefined();
        }
      }
    }
  });

  test("official and third-party DeepSeek aliases retain provider-sensitive routing", () => {
    const options = { surface: "terminal" as const, toolNames };
    const model = { id: "deepseek-v4-flash", name: "DeepSeek V4 Flash" };
    expect(renderPreset({ ...model, provider: "deepseek" }, options)?.name).toBe("deepseek-v4-1-flash");
    expect(renderPreset({ ...model, provider: "openrouter" }, options)?.name).toBe("deepseek-v4-flash");
    expect(renderPreset(model, options)?.name).toBe("deepseek-v4-flash");
  });
});
