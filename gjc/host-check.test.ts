import { describe, expect, test } from "bun:test";
import { closeSync, fstatSync, openSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { withDestinationLock } from "./filesystem.ts";
import {
  CODEX_SMOKE_PROMPT,
  codexPromptMode,
  installedDestinationRoot,
  runInstalledCodex,
  validateCodexPrompt,
} from "./host-check.ts";

describe("Codex prompt validation", () => {
  test("accepts an absent prompt for the supported two-turn smoke mode", () => {
    expect(validateCodexPrompt(undefined)).toBeUndefined();
    expect(codexPromptMode(undefined)).toEqual({ prompt: CODEX_SMOKE_PROMPT, turns: 2 });
  });

  test("accepts a nonempty prompt unchanged so interior spacing is preserved", () => {
    const prompt = "  Keep   this  prompt  exactly.  ";
    expect(validateCodexPrompt(prompt)).toBe(prompt);
    expect(codexPromptMode(prompt)).toEqual({ prompt, turns: 1 });
  });

  test.each(["", " ", "\t", "\n \t "])("refuses explicit %j prompt", prompt => {
    expect(() => validateCodexPrompt(prompt)).toThrow("explicit empty or whitespace-only --prompt");
    expect(() => codexPromptMode(prompt)).toThrow("explicit empty or whitespace-only --prompt");
  });
});

describe("runInstalledCodex prompt gate", () => {
  test("rejects an explicit empty prompt before SDK auth resolution", async () => {
    let authCalls = 0;
    const sdk = {
      VERSION: "0.22.2",
      discoverAuthStorage: async () => {
        authCalls += 1;
        throw new Error("auth resolver must not run");
      },
    };
    await expect(
      runInstalledCodex(sdk as never, {
        receipt: "/tmp/unused-receipt.json",
        authProfile: "/tmp/unused-auth-profile",
        artifact: "/tmp/unused-artifact.js",
        modelId: "gpt-6.2-astra",
        prompt: "",
        lockFd: 0,
      }),
    ).rejects.toThrow("explicit empty or whitespace-only --prompt");
    expect(authCalls).toBe(0);
  });
});

describe("host-check CLI prompt gate", () => {
  test("a real child with an explicit empty argument fails before auth/artifact/provider work", async () => {
    const child = Bun.spawn(
      [process.execPath, join(import.meta.dir, "host-check.ts"), "--codex", "gpt-6.2-astra", ""],
      {
        cwd: import.meta.dir,
        env: { PATH: process.env.PATH ?? "" },
        stdout: "pipe",
        stderr: "pipe",
      },
    );
    const timer = setTimeout(() => child.kill(), 15000);
    const [stdout, stderr, exit] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
    clearTimeout(timer);
    expect(exit).not.toBe(0);
    expect(stdout).toBe("");
    expect(stderr).toContain("explicit empty or whitespace-only --prompt");
    expect(stderr).not.toContain("authorized GJC environment");
    expect(stderr).not.toContain("OMP_SUPERKIT_INSTALLED_ENTRY");
    expect(stderr).not.toContain("Installed adapter entry missing");
  });
});

interface Installation {
  root: string;
  artifact: string;
}

/** A real private installation tree whose root is a valid lock destination. */
async function installation(): Promise<Installation> {
  const root = await mkdtemp(join(tmpdir(), "superkit-lock-"));
  await mkdir(join(root, "adapter"), { mode: 0o700 });
  const artifact = join(root, "adapter", "index.js");
  await writeFile(artifact, "export default () => {};\n", { mode: 0o600 });
  return { root, artifact };
}

/** Official resolver fake: proves admission only by being reached, then fails opaquely. */
function officialAuthFailure(counter: { calls: number }) {
  return {
    VERSION: "0.22.2",
    async discoverAuthStorage(selected: string) {
      expect(selected).toBe("/operator-selected-profile");
      counter.calls += 1;
      throw new Error("PRIVATE_AUTH_DETAIL PRIVATE_ACCOUNT_DETAIL");
    },
  } as unknown as Parameters<typeof runInstalledCodex>[0];
}

describe("installed destination derivation", () => {
  test("maps only an exact absolute <root>/adapter/index.js entry", () => {
    const root = join(tmpdir(), "superkit-derived-root");
    expect(installedDestinationRoot(join(root, "adapter", "index.js"))).toBe(root);
    for (const invalid of [
      "adapter/index.js",
      `${root}/adapter/../adapter/index.js`,
      join(root, "adapter", "other.js"),
      join(root, "index.js"),
      "/adapter/index.js",
    ]) {
      expect(() => installedDestinationRoot(invalid)).toThrow("Installed adapter entry");
    }
  });
});

describe("runInstalledCodex destination lifetime lock", () => {
  test("a genuinely held descriptor admits official auth and stays open through cleanup", async () => {
    const { root, artifact } = await installation();
    const receipt = join(root, "receipt.json");
    try {
      await withDestinationLock(root, "install", async lockFd => {
        expect(typeof lockFd).toBe("number");
        const before = fstatSync(lockFd!);
        const counter = { calls: 0 };
        await runInstalledCodex(officialAuthFailure(counter), {
          receipt,
          authProfile: "/operator-selected-profile",
          artifact,
          modelId: "gpt-6.2-sol",
          lockFd,
        });
        // A closed borrowed descriptor would throw EBADF here.
        const after = fstatSync(lockFd!);
        expect({ dev: after.dev, ino: after.ino }).toEqual({ dev: before.dev, ino: before.ino });
        const raw = await readFile(receipt, "utf8");
        expect(counter.calls).toBe(1);
        expect(JSON.parse(raw).stage).toBe("official-auth-resolution");
        expect(raw).not.toMatch(/PRIVATE|operator-selected-profile/);
      });
    } finally {
      await rm(root, { recursive: true });
    }
  });

  test("a missing descriptor fails closed before any auth call", async () => {
    const { root, artifact } = await installation();
    const receipt = join(root, "receipt.json");
    try {
      const counter = { calls: 0 };
      await runInstalledCodex(officialAuthFailure(counter), {
        receipt,
        authProfile: "/operator-selected-profile",
        artifact,
        modelId: "gpt-6.2-sol",
      });
      const result = JSON.parse(await readFile(receipt, "utf8"));
      expect(counter.calls).toBe(0);
      expect(result.stage).toBe("destination-lifetime-lock");
      expect(result.actualInference).toBe(false);
      expect(result.cleanupSucceeded).toBe(true);
      expect(result.turns).toEqual([]);
    } finally {
      await rm(root, { recursive: true });
    }
  });

  test("a descriptor held for a different destination fails closed without being closed", async () => {
    const first = await installation();
    const second = await installation();
    const receipt = join(second.root, "receipt.json");
    try {
      await withDestinationLock(first.root, "install", async firstLock => {
        await withDestinationLock(second.root, "install", async secondLock => {
          const borrowed = fstatSync(firstLock!);
          expect(borrowed.ino).not.toBe(fstatSync(secondLock!).ino);
          const counter = { calls: 0 };
          await runInstalledCodex(officialAuthFailure(counter), {
            receipt,
            authProfile: "/operator-selected-profile",
            artifact: second.artifact,
            modelId: "gpt-6.2-sol",
            lockFd: firstLock,
          });
          expect(counter.calls).toBe(0);
          expect(fstatSync(firstLock!).ino).toBe(borrowed.ino);
          expect(JSON.parse(await readFile(receipt, "utf8")).stage).toBe("destination-lifetime-lock");
        });
      });
    } finally {
      await rm(first.root, { recursive: true });
      await rm(second.root, { recursive: true });
    }
  });

  test("a descriptor that is not the destination lock fails closed", async () => {
    const { root, artifact } = await installation();
    const receipt = join(root, "receipt.json");
    try {
      await withDestinationLock(root, "install", async () => {
        const borrowed = openSync(artifact, "r");
        try {
          const counter = { calls: 0 };
          await runInstalledCodex(officialAuthFailure(counter), {
            receipt,
            authProfile: "/operator-selected-profile",
            artifact,
            modelId: "gpt-6.2-sol",
            lockFd: borrowed,
          });
          expect(counter.calls).toBe(0);
          expect(JSON.parse(await readFile(receipt, "utf8")).stage).toBe("destination-lifetime-lock");
        } finally {
          closeSync(borrowed);
        }
      });
    } finally {
      await rm(root, { recursive: true });
    }
  });

  test("a non-exact artifact path is refused before lock admission or auth", async () => {
    const { root, artifact } = await installation();
    try {
      await withDestinationLock(root, "install", async lockFd => {
        const invalidPaths = [
          "adapter/index.js",
          `${root}/adapter/../adapter/index.js`,
          join(root, "adapter", "other.js"),
          join(root, "index.js"),
        ];
        for (const [index, invalid] of invalidPaths.entries()) {
          const receipt = join(root, `invalid-${index}.json`);
          const counter = { calls: 0 };
          await runInstalledCodex(officialAuthFailure(counter), {
            receipt,
            authProfile: "/operator-selected-profile",
            artifact: invalid,
            modelId: "gpt-6.2-sol",
            lockFd,
          });
          expect(counter.calls).toBe(0);
          const result = JSON.parse(await readFile(receipt, "utf8"));
          expect(result.stage).toBe("destination-lifetime-lock");
          expect(result.actualInference).toBe(false);
        }
      });
    } finally {
      await rm(root, { recursive: true });
    }
  });
});

describe("host-check CLI destination lifetime lock", () => {
  test("a worker is not spawned without the inherited matching descriptor", async () => {
    const { root, artifact } = await installation();
    const bin = join(root, "bin");
    const marker = join(root, "worker-started");
    await mkdir(bin, { mode: 0o700 });
    await writeFile(join(bin, "gjc"), `#!/bin/sh\nprintf '%s\\n' "$*" > "${marker}"\nexit 0\n`, { mode: 0o700 });
    try {
      const child = Bun.spawn(
        [process.execPath, join(import.meta.dir, "host-check.ts"), "--codex", "gpt-6.2-astra"],
        {
          cwd: import.meta.dir,
          env: {
            PATH: `${bin}:${process.env.PATH ?? ""}`,
            GJC_CODING_AGENT_DIR: join(root, "auth-profile"),
            OMP_SUPERKIT_INSTALLED_ENTRY: artifact,
          },
          stdout: "pipe",
          stderr: "pipe",
        },
      );
      const timer = setTimeout(() => child.kill(), 15000);
      const [stdout, stderr, exit] = await Promise.all([
        new Response(child.stdout).text(),
        new Response(child.stderr).text(),
        child.exited,
      ]);
      clearTimeout(timer);
      expect(exit).not.toBe(0);
      expect(stdout).toBe("");
      expect(stderr).toContain("Missing or mismatched destination lifetime lock");
      expect(await Bun.file(marker).exists()).toBe(false);
    } finally {
      await rm(root, { recursive: true });
    }
  });

  test("the launcher explicitly hands the verified lock OFD to the spawned worker", async () => {
    const { root, artifact } = await installation();
    const bin = join(root, "bin");
    const identity = join(root, "worker-stdin");
    const argv = join(root, "worker-argv");
    await mkdir(bin, { mode: 0o700 });
    await writeFile(
      join(bin, "gjc"),
      `#!/bin/sh\nstat -Lc '%d:%i' /proc/self/fd/0 > "${identity}"\nflock -n 0 -c true\necho "locked=$?" >> "${identity}"\nprintf '%s\\n' "$@" > "${argv}"\nexit 0\n`,
      { mode: 0o700 },
    );
    try {
      await withDestinationLock(root, "install", async lockFd => {
        const expected = fstatSync(lockFd!);
        const child = Bun.spawn(
          [process.execPath, join(import.meta.dir, "host-check.ts"), "--codex", "gpt-6.2-astra"],
          {
            cwd: import.meta.dir,
            env: {
              PATH: `${bin}:${process.env.PATH ?? ""}`,
              GJC_CODING_AGENT_DIR: join(root, "auth-profile"),
              OMP_SUPERKIT_INSTALLED_ENTRY: artifact,
            },
            stdin: lockFd,
            stdout: "pipe",
            stderr: "pipe",
          },
        );
        const timer = setTimeout(() => child.kill(), 15000);
        const [stdout, stderr, exit] = await Promise.all([
          new Response(child.stdout).text(),
          new Response(child.stderr).text(),
          child.exited,
        ]);
        clearTimeout(timer);
        // The fake worker produced no receipt, so the launcher must refuse...
        expect(exit).not.toBe(0);
        expect(stdout).toBe("");
        expect(stderr).toContain("did not return evidence");
        // ...but only after inheriting the exact held lock on stdin.
        const [recordedIdentity, lockState] = (await readFile(identity, "utf8")).trim().split("\n");
        expect(recordedIdentity).toBe(`${expected.dev}:${expected.ino}`);
        expect(lockState).toBe("locked=0");
        expect(await readFile(argv, "utf8")).toContain("openai-codex/gpt-6.2-astra");
        // The launcher retained its borrowed descriptor while the worker ran.
        expect(fstatSync(lockFd!).ino).toBe(expected.ino);
      });
    } finally {
      await rm(root, { recursive: true });
    }
  });
});
