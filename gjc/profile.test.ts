import { expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir, homedir } from "node:os";
import { join } from "node:path";
import { assertDedicatedProfile, PROFILE_MARKER, PROFILE_SCHEMA, readRuntimeProfileSelectors } from "./profile.ts";
import { codexModelId, runInstalledCodex, summarizeCodexPayload } from "./host-check.ts";
import { ADDITION_MARKER } from "./behavior.ts";

async function fixture(run: (profile: string) => Promise<void>): Promise<void> {
  const root = await mkdtemp(join(tmpdir(), "superkit-profile-test-"));
  const profile = join(root, "agent");
  await mkdir(join(profile, "extensions"), { recursive: true });
  try {
    await run(profile);
  } finally {
    await rm(root, { recursive: true });
  }
}

test("transient runtime denial requires a subsequent readable selector proof and drops other values", async () => {
  let reads = 0;
  const selectors = await readRuntimeProfileSelectors(async () => {
    reads += 1;
    if (reads === 1) throw Object.assign(new Error("private error"), { code: "EACCES" });
    return "HOME=/fixture-home\0GJC_CODING_AGENT_DIR=/fixture-profile\0PRIVATE_VALUE=do-not-return\0";
  });
  expect(reads).toBe(2);
  expect(selectors).toEqual({ HOME: "/fixture-home", GJC_CODING_AGENT_DIR: "/fixture-profile" });
});

test("persistently unreadable runtimes still refuse after bounded rechecks without error disclosure", async () => {
  let reads = 0;
  await expect(
    readRuntimeProfileSelectors(async () => {
      reads += 1;
      throw Object.assign(new Error("PRIVATE_RUNTIME_DETAIL"), { code: "EACCES" });
    }),
  ).rejects.toThrow("Cannot verify an operating runtime's profile boundary");
  expect(reads).toBe(3);
});

test("a vanished runtime is distinguished from an unreadable live runtime", async () => {
  for (const code of ["ENOENT", "ESRCH"]) {
    expect(
      await readRuntimeProfileSelectors(async () => {
        throw Object.assign(new Error("PRIVATE_RUNTIME_DETAIL"), { code });
      }),
    ).toBeUndefined();
  }
});

async function mark(profile: string, overrides: Record<string, unknown> = {}): Promise<void> {
  await writeFile(
    join(profile, PROFILE_MARKER),
    JSON.stringify({
      schema: PROFILE_SCHEMA,
      profile: await realpath(profile),
      purpose: "astra-sol-local-validation",
      ...overrides,
    }),
  );
}

test("rejects relative and default profiles before reading their contents", async () => {
  await expect(assertDedicatedProfile("relative/agent")).rejects.toThrow("must be absolute");
  await expect(assertDedicatedProfile(join(homedir(), ".gjc/agent"))).rejects.toThrow("default user agent profile");
});

test("requires an exact assignment-created marker", async () => {
  await fixture(async profile => {
    await expect(assertDedicatedProfile(profile)).rejects.toThrow();
    for (const overrides of [
      { schema: "unrecognized" },
      { profile: "/different/profile" },
      { purpose: "production" },
    ]) {
      await mark(profile, overrides);
      await expect(assertDedicatedProfile(profile)).rejects.toThrow("marker does not match");
    }
  });
});

test("permits only the marked profile not consumed by an operating runtime", async () => {
  await fixture(async profile => {
    await mark(profile);
    await assertDedicatedProfile(profile);
    const child = Bun.spawn([process.execPath, "-e", "process.stdout.write('ready'); setInterval(() => {}, 10000)"], {
      env: { ...process.env, GJC_CODING_AGENT_DIR: profile },
      stdout: "pipe",
      stderr: "pipe",
    });
    try {
      const reader = child.stdout.getReader();
      const ready = await reader.read();
      expect(new TextDecoder().decode(ready.value)).toBe("ready");
      reader.releaseLock();
      await expect(assertDedicatedProfile(profile)).rejects.toThrow("consumed by an operating runtime");
    } finally {
      child.kill();
      await child.exited;
    }
  });
});

test("rejects an extensions symlink before creating any executable probes", async () => {
  await fixture(async profile => {
    await mark(profile);
    const extensionPath = join(profile, "extensions");
    await rm(extensionPath, { recursive: true });
    const redirected = join(profile, "redirected");
    await mkdir(redirected);
    await symlink(redirected, extensionPath);
    await expect(assertDedicatedProfile(profile)).rejects.toThrow("redirected extensions directory");
  });
});

test("Codex harness accepts only exact authorized target IDs", () => {
  for (const model of ["gpt-6.2-astra", "gpt-6.2-sol"]) expect(codexModelId(model)).toBe(model);
  for (const model of ["gpt-6.1-sol", "openai/gpt-6.2-sol", "gpt-6.2-sol-pro", "anything-astra", ""]) {
    expect(() => codexModelId(model)).toThrow("Select exactly");
  }
});

test("wire summary recognizes both Codex system carriers and excludes user data", () => {
  const baseline = ["host policy", "project block"];
  const instructions = baseline.join("\n\n") + "\n\n" + ADDITION_MARKER;
  const fromInstructions = summarizeCodexPayload({ instructions }, baseline);
  const fromInput = summarizeCodexPayload(
    {
      input: [
        {
          role: "developer",
          content: [{ type: "input_text", text: instructions }],
        },
        { role: "user", content: "PRIVATE_USER_CONTENT " + ADDITION_MARKER },
      ],
      headers: { authorization: "PRIVATE_HEADER_CONTENT" },
    },
    baseline,
  );
  expect(fromInput).toEqual(fromInstructions);
  expect(fromInput.additions).toBe(1);
  expect(fromInput.preservedBaseline).toBe(true);
  expect(JSON.stringify(fromInput)).not.toMatch(/PRIVATE|host policy|project block/);
  expect(summarizeCodexPayload({ input: [{ role: "user", content: instructions }] }, baseline).additions).toBe(0);
  expect(summarizeCodexPayload({ instructions: ADDITION_MARKER }, baseline).preservedBaseline).toBe(false);
  expect(summarizeCodexPayload({ instructions }, []).preservedBaseline).toBe(false);
  expect(summarizeCodexPayload(null, baseline).preservedBaseline).toBe(false);
});

test("official auth resolution failure is stage scoped and never serializes sensitive errors", async () => {
  await fixture(async profile => {
    const receipt = join(profile, "auth-failure.json");
    let resolverCalls = 0;
    const sdk = {
      VERSION: "0.22.2",
      async discoverAuthStorage(selected: string) {
        expect(selected).toBe("/operator-selected-profile");
        resolverCalls += 1;
        throw new Error("PRIVATE_AUTH_DETAIL PRIVATE_ACCOUNT_DETAIL");
      },
    } as unknown as Parameters<typeof runInstalledCodex>[0];
    await runInstalledCodex(sdk, {
      receipt,
      authProfile: "/operator-selected-profile",
      artifact: "/unused-entry.js",
      modelId: "gpt-6.2-sol",
    });
    const raw = await readFile(receipt, "utf8");
    const result = JSON.parse(raw);
    expect(resolverCalls).toBe(1);
    expect(result.stage).toBe("official-auth-resolution");
    expect(result.actualInference).toBe(false);
    expect(result.cleanupSucceeded).toBe(true);
    expect(result.turns).toEqual([]);
    expect(raw).not.toMatch(/PRIVATE|operator-selected-profile/);
  });
});

test("missing exact catalog target closes borrowed auth and isolated settings without inference", async () => {
  await fixture(async profile => {
    const receipt = join(profile, "missing-target.json");
    const closed: string[] = [];
    const sdk = {
      VERSION: "0.22.2",
      async discoverAuthStorage() {
        return {
          hasAuth: () => true,
          close() {
            closed.push("auth");
          },
        };
      },
      Settings: {
        isolated() {
          return {
            async close() {
              closed.push("settings");
            },
          };
        },
      },
      ModelRegistry: class {
        find(provider: string, model: string) {
          expect(provider).toBe("openai-codex");
          expect(model).toBe("gpt-6.2-astra");
          return undefined;
        }
        dispose() {
          closed.push("registry");
        }
      },
    } as unknown as Parameters<typeof runInstalledCodex>[0];
    await runInstalledCodex(sdk, {
      receipt,
      authProfile: "/operator-selected-profile",
      artifact: "/unused-entry.js",
      modelId: "gpt-6.2-astra",
    });
    const result = JSON.parse(await readFile(receipt, "utf8"));
    expect(result.stage).toBe("target-catalog-lookup");
    expect(result.actualInference).toBe(false);
    expect(result.targetAuthAvailable).toBe(true);
    expect(result.failure.exactTargetUnresolved).toBe(true);
    expect(closed).toEqual(["registry", "settings", "auth"]);
    expect(result.turns).toEqual([]);
  });
});
