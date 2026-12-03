import { describe, expect, test } from "bun:test";
import { chmod, link, lstat, mkdir, mkdtemp, readFile, readdir, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import {
  ARTIFACT_SPECS,
  buildStandaloneArtifacts,
  INSTALL_SCHEMA,
  MANIFEST_NAME,
  PINNED_UPSTREAM_REVISION,
  SOURCE_INPUTS,
  install,
  manifestFingerprint,
  parseCli,
  parseGjcVersion,
  recover,
  run,
  status,
  uninstall,
  type InstallerDependencies,
  type SourceGit,
} from "./install.ts";
import { assertDedicatedProfile, PROFILE_MARKER, PROFILE_SCHEMA } from "./profile.ts";
import { operationPaths, readOperation } from "./filesystem.ts";

const FIXTURE_HEAD = "ab".repeat(20);
const AUTH_SELECTOR = "/operator/selected/official-auth-profile";

const LICENSE_CORE = `MIT License

Copyright (c) 2025 Mario Zechner (upstream pi-mono)
Copyright (c) 2026 Yeongyu Kim and senpi contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND.
`;

const SOURCE_CONTENT: Record<string, string> = {
  "gjc/index.ts": "export default function activate() {}\n",
  "gjc/behavior.ts": 'export const ADDITION_MARKER = "<fixture>";\n',
  "gjc/host-check.ts": 'export const fixture = "host-check";\n',
  "gjc/profile.ts": 'export const fixture = "profile";\n',
  "gjc/install.ts": 'export const fixture = "install";\n',
  "gjc/filesystem.ts": 'export const fixture = "filesystem";\n',
  "prompts/models/model-matchers.js": "export function isGpt62Model() { return true; }\n",
  "gjc/LICENSE": `${LICENSE_CORE}\nScope: fixture-only adapter notice.\n`,
  "prompts/models/LICENSE": LICENSE_CORE,
};

const DEFAULT_ARTIFACTS: Record<string, string> = {
  "adapter/index.js": "export default function activate() {}\n",
  "standalone.js": "// fixture standalone\n",
  "manage.js": "// fixture manage\n",
};

interface FixtureOptions {
  head?: string;
  ancestor?: boolean;
  dirty?: boolean;
  env?: Record<string, string | undefined>;
}

interface Fixture {
  base: string;
  sourceRoot: string;
  root: string;
  authSelector: string;
  deps: InstallerDependencies;
}

function makeGit(options: FixtureOptions): SourceGit {
  return {
    head: async () => options.head ?? FIXTURE_HEAD,
    isAncestor: async () => options.ancestor ?? true,
    dirty: async () => options.dirty ?? false,
  };
}

function fakeBuilder(overrides: Record<string, string> = {}) {
  return async ({ outdir }: { outdir: string }): Promise<void> => {
    await mkdir(join(outdir, "adapter"), { recursive: true });
    for (const path of Object.keys(DEFAULT_ARTIFACTS)) {
      await writeFile(join(outdir, path), overrides[path] ?? DEFAULT_ARTIFACTS[path]!);
    }
  };
}

async function writeSource(root: string): Promise<void> {
  for (const [relative, content] of Object.entries(SOURCE_CONTENT)) {
    const path = join(root, relative);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, content);
  }
}

async function makeFixture(options: FixtureOptions = {}): Promise<Fixture> {
  const base = await mkdtemp(join(tmpdir(), "superkit-install-fixture-"));
  const sourceRoot = join(base, "source tree with spaces");
  const root = join(base, "destination with spaces", "standalone root");
  await writeSource(sourceRoot);
  const env = options.env ?? { ...process.env, GJC_CODING_AGENT_DIR: AUTH_SELECTOR };
  return {
    base,
    sourceRoot,
    root,
    authSelector: env.GJC_CODING_AGENT_DIR ?? AUTH_SELECTOR,
    deps: {
      sourceRoot,
      version: async () => "gjc/0.22.2",
      git: makeGit(options),
      build: fakeBuilder(),
      scriptPath: join(sourceRoot, "gjc/install.ts"),
      env,
    },
  };
}

async function withFixture(body: (fixture: Fixture) => Promise<void>, options: FixtureOptions = {}): Promise<void> {
  const fixture = await makeFixture(options);
  try {
    await body(fixture);
  } finally {
    await rm(fixture.base, { recursive: true, force: true });
  }
}

async function failure(promise: Promise<unknown>): Promise<Error> {
  let caught: unknown;
  try {
    await promise;
  } catch (error) {
    caught = error;
  }
  if (!(caught instanceof Error)) throw new Error("Expected the operation to reject with an Error");
  return caught;
}

function syncFailure(body: () => void): Error {
  let caught: unknown;
  try {
    body();
  } catch (error) {
    caught = error;
  }
  if (!(caught instanceof Error)) throw new Error("Expected the operation to throw an Error");
  return caught;
}

async function readManifest(root: string): Promise<Record<string, any>> {
  return JSON.parse(await readFile(join(root, MANIFEST_NAME), "utf8"));
}

async function pendingOperation(root: string) {
  const value = await readOperation(root, [MANIFEST_NAME, ...ARTIFACT_SPECS.map(spec => spec.path)]);
  if (!value) throw new Error("Expected a pending operation");
  return value;
}

async function operationAtBarrier(fixture: Fixture, operation: "install" | "uninstall", phase: string) {
  const program = `
import { install, uninstall } from ${JSON.stringify(join(import.meta.dir, "install.ts"))};
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
const root=${JSON.stringify(fixture.root)}, sourceRoot=${JSON.stringify(fixture.sourceRoot)};
const artifacts=${JSON.stringify(DEFAULT_ARTIFACTS)};
const deps={sourceRoot,version:async()=>"0.22.2",git:{head:async()=>${JSON.stringify(FIXTURE_HEAD)},isAncestor:async()=>true,dirty:async()=>false},
build:async({outdir})=>{await mkdir(join(outdir,"adapter"),{recursive:true});for(const [path,data] of Object.entries(artifacts))await writeFile(join(outdir,path),data);},
checkpoint:async(current)=>{if(current===${JSON.stringify(phase)}){console.log("BARRIER");await Bun.stdin.text();}}};
try{console.log(JSON.stringify(await ${operation}({root,revision:${JSON.stringify(FIXTURE_HEAD)}},deps)));}
catch(error){console.error(error.message);process.exitCode=1;}
`;
  const child = Bun.spawn([process.execPath, "-e", program], {
    cwd: fixture.base, stdin: "pipe", stdout: "pipe", stderr: "pipe",
  });
  const reader = child.stdout.getReader();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const value = await Promise.race([
      reader.read(),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("Fixture barrier timed out")), 10000); }),
    ]);
    if (value.done || !new TextDecoder().decode(value.value).includes("BARRIER")) {
      throw new Error("Fixture worker failed before barrier");
    }
  } catch (error) {
    child.kill("SIGKILL"); await child.exited; throw error;
  } finally {
    if (timer) clearTimeout(timer);
    reader.releaseLock();
  }
  return child;
}

async function runtimeAtBarrier(fixture: Fixture, bootstrap: boolean) {
  const standalone = `
import { spawn } from "node:child_process";
import { pathToFileURL } from "node:url";
if (${bootstrap} && process.argv[2] !== "--fixture-bootstrap") {
  const child = spawn(process.execPath, [import.meta.path, "--fixture-bootstrap"], {
    stdio: ["inherit", "inherit", "ignore", "ipc"], env: process.env,
  });
  child.once("message", message => {
    process.stdout.write(JSON.stringify(message) + "\\n", () => process.kill(process.pid, "SIGKILL"));
  });
  await new Promise(resolve => child.once("exit", resolve));
} else {
  const server = Bun.serve({hostname:"127.0.0.1",port:0,async fetch(request) {
    if (new URL(request.url).pathname === "/stop") {
      server.stop(); return new Response("stopped");
    }
    const loaded = await import(pathToFileURL(process.env.OMP_SUPERKIT_INSTALLED_ENTRY).href);
    server.stop(); return Response.json({marker:loaded.marker});
  }});
  const ready = {phase:"RUNTIME_BARRIER",port:server.port};
  if (process.send) process.send(ready); else console.log(JSON.stringify(ready));
}
`;
  await install({ root: fixture.root, revision: FIXTURE_HEAD }, {
    ...fixture.deps,
    build: fakeBuilder({ "standalone.js": standalone, "adapter/index.js": 'export const marker = "original";\n' }),
  });
  const program = `
import {run} from ${JSON.stringify(join(import.meta.dir, "install.ts"))};
try { await run({root:${JSON.stringify(fixture.root)},model:"gpt-6.2-astra"},{version:async()=>"0.22.2"}); }
catch(error) {
  if (!error.message.includes("Standalone harness exited")) throw error;
  console.error("EXPECTED_RUNTIME_EXIT"); process.exitCode=1;
}`;
  const manager = Bun.spawn([process.execPath, "-e", program], {
    cwd: fixture.base, env: { HOME: process.env.HOME ?? homedir(), PATH: process.env.PATH ?? "" }, stdin: "ignore", stdout: "pipe", stderr: "pipe",
  });
  const reader = manager.stdout.getReader();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let line = "";
  try {
    await Promise.race([
      (async () => {
        while (!line.includes("\n")) {
          const part = await reader.read();
          if (part.done) throw new Error("Runtime fixture exited before barrier");
          line += new TextDecoder().decode(part.value);
        }
      })(),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("Runtime barrier timed out")), 10000); }),
    ]);
  } catch (error) {
    manager.kill("SIGKILL"); await manager.exited;
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
    throw error;
  } finally {
    if (timer) clearTimeout(timer);
  }
  const ready = JSON.parse(line.trim());
  if (ready.phase !== "RUNTIME_BARRIER" || !Number.isInteger(ready.port)) throw new Error("Invalid runtime barrier");
  const request = (path: string) => fetch(`http://127.0.0.1:${ready.port}/${path}`, { signal: AbortSignal.timeout(10000) });
  let drainPromise: Promise<void> | undefined;
  const drain = () => {
    drainPromise ??= (async () => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([
          (async () => {
            while (!(await reader.read()).done) { /* consume the retained stream to EOF */ }
          })(),
          new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("Runtime exit timed out")), 10000); }),
        ]);
        reader.releaseLock();
      } finally { if (timer) clearTimeout(timer); }
    })();
    return drainPromise;
  };
  return {
    manager, request, drain,
    async close() {
      if (drainPromise) {
        const settled = await drainPromise.then(() => true, () => false);
        if (settled) return;
      }
      await request("stop").catch(() => undefined);
      if (manager.exitCode === null) { manager.kill("SIGKILL"); await manager.exited; }
      await drain().catch(() => undefined);
    },
  };
}

describe("published review process boundaries", () => {
  for (const [operation, phase] of [
    ["install", "install:publishing"], ["install", "install:published"], ["uninstall", "uninstall:quarantined"],
  ] as const) {
    test(`nonprivate descendants preserve ${phase} recovery records and bytes`, async () => {
      await withFixture(async fixture => {
        if (operation === "uninstall") await install({ root: fixture.root, revision: FIXTURE_HEAD }, fixture.deps);
        const child = await operationAtBarrier(fixture, operation, phase);
        child.kill("SIGKILL"); await child.exited;
        const record = await pendingOperation(fixture.root);
        const tree = phase === "install:published" ? fixture.root : record.entry;
        const journal = operationPaths(fixture.root).journal;
        const bytes = await readFile(journal, "utf8");
        const adapter = join(tree, "adapter");
        await chmod(adapter, 0o777);
        for (const dryRun of [true, false]) {
          await expect(recover({ root: fixture.root, dryRun }, fixture.deps)).rejects.toThrow("private");
          expect((await lstat(adapter)).mode & 0o777).toBe(0o777);
          expect(await readFile(journal, "utf8")).toBe(bytes);
          expect(await readFile(join(tree, "standalone.js"), "utf8")).toBe(DEFAULT_ARTIFACTS["standalone.js"]);
        }
        expect((await status({ root: fixture.root })).state).toBe("interrupted");
        await chmod(adapter, 0o700);
        expect((await recover({ root: fixture.root }, fixture.deps)).state).toBe("recovered");
        expect((await status({ root: fixture.root })).state).toBe(operation === "install" ? "installed" : "absent");
      });
    });
  }

  for (const bootstrap of [false, true]) {
    test(`surviving ${bootstrap ? "bootstrap" : "standalone"} keeps the original runtime lock after owner death`, async () => {
      await withFixture(async fixture => {
        const runtime = await runtimeAtBarrier(fixture, bootstrap);
        try {
          if (bootstrap) {
            expect(await runtime.manager.exited).not.toBe(0);
            expect((await new Response(runtime.manager.stderr).text()).trim()).toBe("EXPECTED_RUNTIME_EXIT");
          } else {
            runtime.manager.kill("SIGKILL"); await runtime.manager.exited;
          }
          await expect(uninstall({ root: fixture.root }, fixture.deps)).rejects.toThrow("busy");
          await expect(install({ root: fixture.root, revision: FIXTURE_HEAD }, fixture.deps)).rejects.toThrow("busy");
          expect(await (await runtime.request("release")).json()).toEqual({ marker: "original" });
          await runtime.drain();
          expect((await uninstall({ root: fixture.root }, fixture.deps)).state).toBe("removed");
          expect((await install({ root: fixture.root, revision: FIXTURE_HEAD }, fixture.deps)).state).toBe("installed");
        } finally { await runtime.close(); }
      });
    });
  }

  test("refuses a shared writable parent before a manager can be substituted", async () => {
    await withFixture(async fixture => {
      await chmod(fixture.base, 0o755);
      await mkdir(dirname(fixture.root), { recursive: true });
      await chmod(dirname(fixture.root), 0o777);
      await expect(install({ root: fixture.root, revision: FIXTURE_HEAD }, fixture.deps)).rejects.toThrow();
      await expect(lstat(fixture.root)).rejects.toThrow();
    });
  });

  test("SIGKILL during publication leaves a supported retry, never a partial final root", async () => {
    await withFixture(async fixture => {
      const child = await operationAtBarrier(fixture, "install", "install:publishing");
      child.kill("SIGKILL"); await child.exited;
      expect((await status({ root: fixture.root })).state).not.toBe("invalid");
      await install({ root: fixture.root, revision: FIXTURE_HEAD }, fixture.deps);
      expect((await status({ root: fixture.root })).state).toBe("installed");
    });
  });

  test("SIGKILL after quarantine is discoverable and restart removal completes", async () => {
    await withFixture(async fixture => {
      await install({ root: fixture.root, revision: FIXTURE_HEAD }, fixture.deps);
      const child = await operationAtBarrier(fixture, "uninstall", "uninstall:quarantined");
      child.kill("SIGKILL"); await child.exited;
      expect((await status({ root: fixture.root })).state).not.toBe("absent");
      await uninstall({ root: fixture.root }, fixture.deps);
      expect((await status({ root: fixture.root })).state).toBe("absent");
      expect((await readdir(dirname(fixture.root))).filter(name => name.includes("uninstall-") || name.includes("quarantine-"))).toEqual([]);
    });
  });

  test("concurrent uninstall cannot invalidate a successful unchanged install", async () => {
    await withFixture(async fixture => {
      await install({ root: fixture.root, revision: FIXTURE_HEAD }, fixture.deps);
      const child = await operationAtBarrier(fixture, "install", "install:built");
      try {
        await expect(uninstall({ root: fixture.root }, fixture.deps)).rejects.toThrow("busy");
        child.stdin.end();
        expect(await child.exited).toBe(0);
        expect((await status({ root: fixture.root })).state).toBe("installed");
      } finally {
        if (child.exitCode === null) child.kill("SIGKILL");
        await child.exited;
      }
      expect((await uninstall({ root: fixture.root }, fixture.deps)).state).toBe("removed");
    });
  });

  test("accepts a trusted public parent but publishes only private owned code", async () => {
    await withFixture(async fixture => {
      await chmod(fixture.base, 0o755);
      await mkdir(dirname(fixture.root), { mode: 0o755 });
      await install({ root: fixture.root, revision: FIXTURE_HEAD }, fixture.deps);
      expect((await lstat(dirname(fixture.root))).mode & 0o777).toBe(0o755);
      for (const path of [fixture.root, join(fixture.root, "adapter")]) {
        const stat = await lstat(path);
        expect(stat.mode & 0o777).toBe(0o700);
        expect(stat.uid).toBe(process.geteuid!());
      }
      for (const name of [MANIFEST_NAME, ...ARTIFACT_SPECS.map(spec => spec.path)]) {
        expect((await lstat(join(fixture.root, name))).mode & 0o777).toBe(0o600);
      }
      expect((await status({ root: fixture.root })).state).toBe("installed");
    });
  });

  for (const phase of ["install:published", "uninstall:recorded", "uninstall:removed-file", "uninstall:removed-tree"]) {
    test(`SIGKILL at ${phase} is attributable and recovers after kernel lock release`, async () => {
      await withFixture(async fixture => {
        const operation = phase.startsWith("install:") ? "install" : "uninstall";
        if (operation === "uninstall") await install({ root: fixture.root, revision: FIXTURE_HEAD }, fixture.deps);
        const child = await operationAtBarrier(fixture, operation, phase);
        child.kill("SIGKILL"); await child.exited;
        expect((await status({ root: fixture.root })).state).toBe("interrupted");
        const journal = operationPaths(fixture.root).journal;
        const bytes = await readFile(journal, "utf8");
        expect((await recover({ root: fixture.root, dryRun: true }, fixture.deps)).state).toBe("dry-run");
        expect(await readFile(journal, "utf8")).toBe(bytes);
        await expect(run({ root: fixture.root, model: "gpt-6.2-astra" }, fixture.deps)).rejects.toThrow("Interrupted operation");
        expect((await recover({ root: fixture.root }, fixture.deps)).state).toBe("recovered");
        expect((await status({ root: fixture.root })).state).toBe(operation === "install" ? "installed" : "absent");
        await expect(lstat(journal)).rejects.toMatchObject({ code: "ENOENT" });
        expect((await recover({ root: fixture.root }, fixture.deps)).state).toBe("nothing-pending");
      });
    });
  }

  test("concurrent install cannot publish into an uninstall's quarantined root", async () => {
    await withFixture(async fixture => {
      await install({ root: fixture.root, revision: FIXTURE_HEAD }, fixture.deps);
      const child = await operationAtBarrier(fixture, "uninstall", "uninstall:quarantined");
      try {
        await expect(install({ root: fixture.root, revision: FIXTURE_HEAD }, fixture.deps)).rejects.toThrow("busy");
        child.stdin.end(); expect(await child.exited).toBe(0);
      } finally {
        if (child.exitCode === null) child.kill("SIGKILL");
        await child.exited;
      }
      expect((await status({ root: fixture.root })).state).toBe("absent");
      expect((await install({ root: fixture.root, revision: FIXTURE_HEAD }, fixture.deps)).state).toBe("installed");
    });
  });

  test("a copied operation record cannot recover or remove a different destination", async () => {
    await withFixture(async fixture => {
      const child = await operationAtBarrier(fixture, "install", "install:publishing");
      child.kill("SIGKILL"); await child.exited;
      const original = await pendingOperation(fixture.root);
      const otherRoot = join(dirname(fixture.root), "different destination");
      const copied = operationPaths(otherRoot).journal;
      const bytes = await readFile(operationPaths(fixture.root).journal, "utf8");
      await writeFile(copied, bytes, { mode: 0o600 });
      await expect(recover({ root: otherRoot }, fixture.deps)).rejects.toThrow("root-bound");
      expect(await readFile(copied, "utf8")).toBe(bytes);
      expect(await readFile(join(original.entry, "standalone.js"), "utf8")).toBe(DEFAULT_ARTIFACTS["standalone.js"]);
      await recover({ root: fixture.root }, fixture.deps);
      expect((await status({ root: fixture.root })).state).toBe("installed");
    });
  });

  test("changed quarantined bytes refuse even dry-run recovery and preserve every remaining file", async () => {
    await withFixture(async fixture => {
      await install({ root: fixture.root, revision: FIXTURE_HEAD }, fixture.deps);
      const child = await operationAtBarrier(fixture, "uninstall", "uninstall:quarantined");
      child.kill("SIGKILL"); await child.exited;
      const operation = await pendingOperation(fixture.root);
      await writeFile(join(operation.entry, "LICENSE"), "FOREIGN_CHANGED_BYTES");
      for (const dryRun of [true, false]) {
        await expect(recover({ root: fixture.root, dryRun }, fixture.deps)).rejects.toThrow("content changed");
        expect(await readFile(join(operation.entry, "LICENSE"), "utf8")).toBe("FOREIGN_CHANGED_BYTES");
        expect(await readFile(join(operation.entry, "standalone.js"), "utf8")).toBe(DEFAULT_ARTIFACTS["standalone.js"]);
      }
    });
  });

  test("nonprivate and hardlinked manager files are refused before the runtime spawn", async () => {
    await withFixture(async fixture => {
      await install({ root: fixture.root, revision: FIXTURE_HEAD }, fixture.deps);
      let spawns = 0;
      fixture.deps.spawn = async () => { spawns++; return 0; };
      const manager = join(fixture.root, "manage.js");
      await chmod(manager, 0o666);
      await expect(run({ root: fixture.root, model: "gpt-6.2-astra" }, fixture.deps)).rejects.toThrow("private owned file");
      expect((await lstat(manager)).mode & 0o777).toBe(0o666);
      await chmod(manager, 0o600);
      const outside = join(fixture.base, "linked manager");
      await link(manager, outside);
      await expect(run({ root: fixture.root, model: "gpt-6.2-astra" }, fixture.deps)).rejects.toThrow("private owned file");
      expect(spawns).toBe(0);
      expect(await readFile(outside, "utf8")).toBe(DEFAULT_ARTIFACTS["manage.js"]);
      await rm(outside);
      expect((await run({ root: fixture.root, model: "gpt-6.2-astra" }, fixture.deps)).state).toBe("completed");
      expect(spawns).toBe(1);
    });
  });
});

describe("installer CLI and version contract", () => {
  test("accepts exactly the documented commands and flags", () => {
    expect(parseCli([]).command).toBe("help");
    expect(parseCli(["--help"]).command).toBe("help");
    expect(
      parseCli(["install", "--root", "/tmp/root", "--revision", FIXTURE_HEAD, "--allow-dirty", "--dry-run"]),
    ).toEqual({
      command: "install",
      options: { root: "/tmp/root", revision: FIXTURE_HEAD, allowDirty: true, dryRun: true },
    });
    expect(parseCli(["status", "--root", "/tmp/root", "--dry-run"]).command).toBe("status");
    expect(parseCli(["uninstall", "--root", "/tmp/root"]).command).toBe("uninstall");
    expect(parseCli(["run", "--root", "/tmp/root", "--model", "gpt-6.2-astra", "--prompt", "hello"])).toEqual({
      command: "run",
      options: { root: "/tmp/root", model: "gpt-6.2-astra", prompt: "hello" },
    });
    expect(() => parseCli(["run", "--model", "gpt-6.2-astra", "--dry-run"])).toThrow("not valid for run");
    expect(() => parseCli(["install", "--revision", FIXTURE_HEAD, "--model", "x"])).toThrow("not valid for install");
    expect(() => parseCli(["install", "--root"])).toThrow("Missing value");
    expect(() => parseCli(["install", "--build", "x"])).toThrow("Unknown option");
    expect(() => parseCli(["install", "--root", "/a", "--root", "/b"])).toThrow("Duplicate option");
    expect(() => parseCli(["console"])).toThrow("Unknown command");

    const sentinel = "PRIVATE_CREDENTIAL_STYLE_VALUE";
    for (const args of [
      [`unknown-${sentinel}`],
      ["install", `--${sentinel}`, "x"],
      ["install", "--root", "/a", "--root", "/b"],
    ]) {
      expect(syncFailure(() => parseCli(args)).message).not.toContain(sentinel);
    }
  });

  test("parses only exact GJC version strings", () => {
    expect(parseGjcVersion("0.22.2")).toBe("0.22.2");
    expect(parseGjcVersion("gjc/0.22.2\n")).toBe("0.22.2");
    expect(parseGjcVersion("0.22.20")).toBe("0.22.20");
    for (const value of ["0.22", "v0.22.2", "gjc/0.22.2 extra", ""]) {
      expect(() => parseGjcVersion(value)).toThrow("version format");
    }
  });

  test("rejects explicit empty prompts before version, installation, or runtime work", async () => {
    await withFixture(async fixture => {
      let probes = 0;
      const deps = {
        ...fixture.deps,
        version: async () => { probes++; return "0.22.2"; },
        spawn: async () => { probes++; return 0; },
      };
      for (const prompt of ["", " \t\n"]) {
        expect(() => parseCli(["run", "--model", "gpt-6.2-astra", "--prompt", prompt])).toThrow("empty");
        await expect(run({ root: fixture.root, model: "gpt-6.2-astra", prompt }, deps)).rejects.toThrow("empty");
      }
      expect(probes).toBe(0);
    });
  });
});

describe("installation lifecycle", () => {
  test("installs, reports status, preserves sibling files, and repeats idempotently", async () => {
    await withFixture(async fixture => {
      const destinationParent = dirname(fixture.root);
      await mkdir(destinationParent, { recursive: true, mode: 0o700 });
      await writeFile(join(destinationParent, "unrelated-user-file.txt"), "keep me");

      const first = await install({ root: fixture.root, revision: FIXTURE_HEAD }, fixture.deps);
      expect(first.state).toBe("installed");
      expect(first.artifacts).toEqual(ARTIFACT_SPECS.map(spec => spec.path));

      const manifest = await readManifest(fixture.root);
      expect(manifest.schema).toBe(INSTALL_SCHEMA);
      expect(manifest.root).toBe(fixture.root);
      expect(manifest.revision).toBe(FIXTURE_HEAD);
      expect(manifest.prefixRevision).toBe(PINNED_UPSTREAM_REVISION);
      expect(manifest.dirty).toBe(false);
      expect(manifest.allowDirty).toBe(false);
      expect(manifest.versions).toEqual({ bun: Bun.version, gjc: "0.22.2" });
      expect(Object.keys(manifest.sources).sort()).toEqual([...SOURCE_INPUTS].sort());
      for (const spec of ARTIFACT_SPECS) {
        const record = manifest.artifacts[spec.path] as {
          path: string;
          sha256: string;
          bytes: number;
          source: { path: string; sha256: string };
        };
        expect(record.path).toBe(spec.path);
        expect(record.sha256).toMatch(/^[0-9a-f]{64}$/);
        expect(record.bytes).toBeGreaterThan(0);
        expect(record.source.path).toBe(spec.source);
        expect(record.source.sha256).toBe(manifest.sources[spec.source]);
      }

      const inspected = await status({ root: fixture.root });
      expect(inspected.state).toBe("installed");

      const second = await install({ root: fixture.root, revision: FIXTURE_HEAD }, fixture.deps);
      expect(second.state).toBe("unchanged");
      expect(await readFile(join(destinationParent, "unrelated-user-file.txt"), "utf8")).toBe("keep me");
    });
  });

  test("dry-run builds and verifies without creating the destination", async () => {
    await withFixture(async fixture => {
      const result = await install({ root: fixture.root, revision: FIXTURE_HEAD, dryRun: true }, fixture.deps);
      expect(result.state).toBe("dry-run");
      await expect(lstat(fixture.root)).rejects.toMatchObject({ code: "ENOENT" });
      expect(await status({ root: fixture.root })).toEqual({ state: "absent", root: fixture.root });
    });
  });

  test("cleans staging after an injected build failure and leaves no destination", async () => {
    await withFixture(async fixture => {
      fixture.deps.build = async ({ outdir }) => {
        await writeFile(join(outdir, "standalone.js"), "partial");
        throw new Error("injected build failure");
      };
      const error = await failure(install({ root: fixture.root, revision: FIXTURE_HEAD }, fixture.deps));
      expect(error.message).toContain("injected build failure");
      await expect(lstat(fixture.root)).rejects.toMatchObject({ code: "ENOENT" });
      const entries = await readdir(dirname(fixture.root)).catch(() => [] as string[]);
      expect(entries.filter(name => name.includes(".stage-"))).toEqual([]);
    });
  });

  test("refuses unknown staged content before publication and preserves the complete stage", async () => {
    await withFixture(async fixture => {
      let stage = "";
      fixture.deps.build = async ({ outdir }) => {
        stage = outdir;
        await fakeBuilder()({ outdir });
        await writeFile(join(outdir, "user-added.tmp"), "preserve");
      };
      const error = await failure(install({ root: fixture.root, revision: FIXTURE_HEAD }, fixture.deps));
      expect(error.message).toContain("preserved");
      expect(await readFile(join(stage, "user-added.tmp"), "utf8")).toBe("preserve");
      expect(await readFile(join(stage, "standalone.js"), "utf8")).toBe(DEFAULT_ARTIFACTS["standalone.js"]);
      await expect(lstat(fixture.root)).rejects.toMatchObject({ code: "ENOENT" });
      expect((await status({ root: fixture.root })).state).toBe("absent");
    });
  });

  test("refuses a foreign destination and refuses a mismatched rebuild", async () => {
    await withFixture(async fixture => {
      await install({ root: fixture.root, revision: FIXTURE_HEAD }, fixture.deps);
      const changedBuild = fakeBuilder({ "standalone.js": "// different artifact\n" });
      const error = await failure(
        install({ root: fixture.root, revision: FIXTURE_HEAD }, { ...fixture.deps, build: changedBuild }),
      );
      expect(error.message).toContain("different sources, artifacts, or build provenance");
      const dryError = await failure(
        install({ root: fixture.root, revision: FIXTURE_HEAD, dryRun: true }, { ...fixture.deps, build: changedBuild }),
      );
      expect(dryError.message).toContain("different sources, artifacts, or build provenance");
      expect((await status({ root: fixture.root })).state).toBe("installed");
    });
  });
});

describe("source verification", () => {
  test("real Bun builds and installer bootstrap ignore undeclared JS shadows", async () => {
    await withFixture(async fixture => {
      const actualSourceRoot = dirname(import.meta.dir);
      for (const input of SOURCE_INPUTS) {
        await writeFile(join(fixture.sourceRoot, input), await readFile(join(actualSourceRoot, input)));
      }
      const baseline = join(fixture.base, "verified build");
      await buildStandaloneArtifacts({ sourceRoot: fixture.sourceRoot, outdir: baseline });
      const shadow = 'throw new Error("UNDECLARED_SHADOW_EXECUTED");\n';
      for (const stem of ["index", "behavior", "profile", "host-check", "install", "filesystem"]) {
        await writeFile(join(fixture.sourceRoot, "gjc", `${stem}.js`), shadow);
      }
      await writeFile(join(fixture.sourceRoot, "prompts/models/model-matchers.ts"), shadow);

      const bootstrap = Bun.spawn([process.execPath, join(fixture.sourceRoot, "gjc/install.ts"), "--help"], {
        cwd: fixture.sourceRoot,
        stdout: "pipe",
        stderr: "pipe",
      });
      const [stdout, stderr, exit] = await Promise.all([
        new Response(bootstrap.stdout).text(),
        new Response(bootstrap.stderr).text(),
        bootstrap.exited,
      ]);
      expect(exit).toBe(0);
      expect(stderr).toBe("");
      expect(stdout).toContain("Usage:");
      expect(stdout).not.toContain("UNDECLARED_SHADOW_EXECUTED");

      const manager = Bun.spawn([process.execPath, join(baseline, "manage.js"), "--help"], {
        cwd: fixture.base, env: { PATH: process.env.PATH }, stdout: "pipe", stderr: "pipe",
      });
      const [managerHelp, managerError, managerExit] = await Promise.all([
        new Response(manager.stdout).text(), new Response(manager.stderr).text(), manager.exited,
      ]);
      expect(managerExit).toBe(0);
      expect(managerError).toBe("");
      expect(managerHelp).toStartWith("Usage:");

      fixture.deps.build = buildStandaloneArtifacts;
      const result = await install({ root: fixture.root, revision: FIXTURE_HEAD }, fixture.deps);
      expect(result.state).toBe("installed");
      expect(result.dirty).toBe(false);
      for (const spec of ARTIFACT_SPECS) {
        if (spec.path === "LICENSE") continue;
        const installed = await readFile(join(fixture.root, spec.path), "utf8");
        expect(installed).toBe(await readFile(join(baseline, spec.path), "utf8"));
        expect(installed).not.toContain("UNDECLARED_SHADOW_EXECUTED");
      }
      expect(await readFile(join(fixture.sourceRoot, "gjc/behavior.js"), "utf8")).toBe(shadow);
    });
  });

  test("refuses revision, version, and pinned-ancestor mismatches before building", async () => {
    await withFixture(async fixture => {
      let builds = 0;
      fixture.deps.build = async ({ outdir }) => {
        builds += 1;
        await fakeBuilder()({ outdir });
      };

      const wrongRevision = await failure(install({ root: fixture.root, revision: "b".repeat(40) }, fixture.deps));
      expect(wrongRevision.message).toContain("does not match --revision");

      const wrongVersion = await failure(
        install(
          { root: fixture.root, revision: FIXTURE_HEAD },
          { ...fixture.deps, version: async () => "gjc/0.22.20" },
        ),
      );
      expect(wrongVersion.message).toContain("Requires installed GJC 0.22.2");

      const diagnostics = await failure(
        install(
          { root: fixture.root, revision: FIXTURE_HEAD },
          { ...fixture.deps, version: async () => ({ stdout: "gjc/0.22.2", stderr: "warning", exit: 0 }) },
        ),
      );
      expect(diagnostics.message).toBe("Cannot verify the installed GJC version");
      expect(diagnostics.message).not.toContain("warning");

      const notDescended = await failure(
        install({ root: fixture.root, revision: FIXTURE_HEAD }, { ...fixture.deps, git: makeGit({ ancestor: false }) }),
      );
      expect(notDescended.message).toContain("pinned upstream");
      expect(builds).toBe(0);
    });
  });

  test("refuses dirty source by default, records explicit --allow-dirty opt-in", async () => {
    await withFixture(
      async fixture => {
        const refused = await failure(install({ root: fixture.root, revision: FIXTURE_HEAD }, fixture.deps));
        expect(refused.message).toContain("pass --allow-dirty");
        await expect(lstat(fixture.root)).rejects.toMatchObject({ code: "ENOENT" });

        const installed = await install({ root: fixture.root, revision: FIXTURE_HEAD, allowDirty: true }, fixture.deps);
        expect(installed.state).toBe("installed");
        const manifest = await readManifest(fixture.root);
        expect(manifest.dirty).toBe(true);
        expect(manifest.allowDirty).toBe(true);

        const repeated = await install({ root: fixture.root, revision: FIXTURE_HEAD, allowDirty: true }, fixture.deps);
        expect(repeated.state).toBe("unchanged");
      },
      { dirty: true },
    );
  });

  test("refuses source mutation during build and cleans staging", async () => {
    await withFixture(async fixture => {
      const builder = fixture.deps.build!;
      fixture.deps.build = async request => {
        await writeFile(join(request.sourceRoot, "gjc/behavior.ts"), "mutated during build\n");
        await builder(request);
      };
      const error = await failure(install({ root: fixture.root, revision: FIXTURE_HEAD }, fixture.deps));
      expect(error.message).toContain("source changed while building");
      await expect(lstat(fixture.root)).rejects.toMatchObject({ code: "ENOENT" });
      const entries = await readdir(dirname(fixture.root)).catch(() => [] as string[]);
      expect(entries.filter(name => name.includes(".install-"))).toEqual([]);
    });
  });

  test("refuses HEAD or dirty-state change during build", async () => {
    await withFixture(async fixture => {
      let head = FIXTURE_HEAD;
      fixture.deps.git = {
        head: async () => head,
        isAncestor: async () => true,
        dirty: async () => false,
      };
      fixture.deps.build = async ({ outdir }) => {
        await fakeBuilder()({ outdir });
        head = "cd".repeat(20);
      };
      const headError = await failure(install({ root: fixture.root, revision: FIXTURE_HEAD }, fixture.deps));
      expect(headError.message).toContain("HEAD changed while building");
    });

    await withFixture(async fixture => {
      let dirty = false;
      fixture.deps.git = {
        head: async () => FIXTURE_HEAD,
        isAncestor: async () => true,
        dirty: async () => dirty,
      };
      fixture.deps.build = async ({ outdir }) => {
        await fakeBuilder()({ outdir });
        dirty = true;
      };
      const dirtyError = await failure(install({ root: fixture.root, revision: FIXTURE_HEAD }, fixture.deps));
      expect(dirtyError.message).toContain("state changed while building");
    });
  });

  test("refuses a symlinked license input before reading it", async () => {
    await withFixture(async fixture => {
      const outside = join(fixture.base, "outside-license.txt");
      await writeFile(outside, LICENSE_CORE);
      await rm(join(fixture.sourceRoot, "prompts/models/LICENSE"));
      await symlink(outside, join(fixture.sourceRoot, "prompts/models/LICENSE"));
      await expect(install({ root: fixture.root, revision: FIXTURE_HEAD }, fixture.deps)).rejects.toThrow(
        "symlinked path component",
      );
    });
  });

  test("refuses a license that does not carry the pinned upstream notice", async () => {
    await withFixture(async fixture => {
      await writeFile(join(fixture.sourceRoot, "gjc/LICENSE"), "MIT License\n\nDifferent notice.\n");
      await expect(install({ root: fixture.root, revision: FIXTURE_HEAD }, fixture.deps)).rejects.toThrow(
        "Adapter license",
      );
    });
  });

  test("never prints or records auth selectors in manifests or failures", async () => {
    await withFixture(async fixture => {
      await install({ root: fixture.root, revision: FIXTURE_HEAD }, fixture.deps);
      const manifestText = await readFile(join(fixture.root, MANIFEST_NAME), "utf8");
      const statusText = JSON.stringify(await status({ root: fixture.root }));
      const failureText = (await failure(install({ root: fixture.root, revision: "c".repeat(40) }, fixture.deps)))
        .message;
      expect(manifestText).not.toContain(fixture.authSelector);
      expect(statusText).not.toContain(fixture.authSelector);
      expect(failureText).not.toContain(fixture.authSelector);
    });
  });
});

describe("path and ownership refusals", () => {
  test("rejects foreign manifest metadata without echoing or deleting it", async () => {
    await withFixture(async fixture => {
      await install({ root: fixture.root, revision: FIXTURE_HEAD }, fixture.deps);
      const manifestPath = join(fixture.root, MANIFEST_NAME);
      const original = await readFile(manifestPath, "utf8");
      const sentinel = "PRIVATE_OPERATOR_METADATA";
      const changes: Array<(manifest: Record<string, any>) => void> = [
        value => {
          value.operatorNote = sentinel;
        },
        value => {
          value.versions.operatorNote = sentinel;
        },
        value => {
          value.artifacts["manage.js"].operatorNote = sentinel;
        },
        value => {
          value.artifacts["manage.js"].source.operatorNote = sentinel;
        },
        value => {
          value.sources.operatorNote = sentinel;
        },
        value => {
          value.artifacts.operatorNote = sentinel;
        },
        value => {
          value.createdAt = sentinel;
        },
        value => {
          value.versions.bun = sentinel;
        },
        value => {
          value.revision = [value.revision];
        },
        value => {
          value.sources["gjc/index.ts"] = [value.sources["gjc/index.ts"]];
        },
        value => {
          value.artifacts["manage.js"].sha256 = [value.artifacts["manage.js"].sha256];
        },
        value => {
          value.artifacts["manage.js"].source.sha256 = [value.artifacts["manage.js"].source.sha256];
        },
      ];
      let spawns = 0;
      for (const change of changes) {
        const altered = JSON.parse(original);
        change(altered);
        const edited = JSON.stringify(altered);
        await writeFile(manifestPath, edited);
        const inspection = await status({ root: fixture.root });
        expect(inspection.state).toBe("invalid");
        expect(JSON.stringify(inspection)).not.toContain(sentinel);
        await expect(install({ root: fixture.root, revision: FIXTURE_HEAD }, fixture.deps)).rejects.toThrow(
          "foreign or modified",
        );
        await expect(uninstall({ root: fixture.root }, fixture.deps)).rejects.toThrow("changed or foreign");
        await expect(
          run(
            { root: fixture.root, model: "gpt-6.2-astra" },
            {
              ...fixture.deps,
              spawn: async () => {
                spawns += 1;
                return 0;
              },
            },
          ),
        ).rejects.toThrow("changed or foreign");
        expect(await readFile(manifestPath, "utf8")).toBe(edited);
      }
      expect(spawns).toBe(0);

      const altered = JSON.parse(original);
      altered.operatorNote = sentinel;
      await writeFile(manifestPath, JSON.stringify(altered));
      const child = Bun.spawn(
        [process.execPath, join(import.meta.dir, "install.ts"), "status", "--root", fixture.root],
        {
          cwd: fixture.base,
          stdout: "pipe",
          stderr: "pipe",
        },
      );
      const [stdout, stderr, exit] = await Promise.all([
        new Response(child.stdout).text(),
        new Response(child.stderr).text(),
        child.exited,
      ]);
      expect(exit).toBe(1);
      expect(JSON.parse(stdout).state).toBe("invalid");
      expect(stdout + stderr).not.toContain(sentinel);
      expect(stderr).toBe("");

      await writeFile(manifestPath, original);
      expect((await status({ root: fixture.root })).state).toBe("installed");
      expect((await install({ root: fixture.root, revision: FIXTURE_HEAD }, fixture.deps)).state).toBe("unchanged");
    });
  });

  test("refuses symlinked source inputs", async () => {
    await withFixture(async fixture => {
      const input = join(fixture.sourceRoot, "gjc/index.ts");
      await rm(input);
      await symlink(join(fixture.sourceRoot, "gjc/behavior.ts"), input);
      await expect(install({ root: fixture.root, revision: FIXTURE_HEAD }, fixture.deps)).rejects.toThrow(
        "symlinked path component",
      );
    });
  });

  test("refuses a symlinked destination ancestor", async () => {
    await withFixture(async fixture => {
      const realParent = join(fixture.base, "real parent");
      await mkdir(realParent);
      const linkedParent = join(fixture.base, "linked parent");
      await symlink(realParent, linkedParent);
      await expect(
        install({ root: join(linkedParent, "standalone"), revision: FIXTURE_HEAD }, fixture.deps),
      ).rejects.toThrow("symlinked path component");
    });
  });

  test("refuses extra, changed, foreign, and symlinked installed entries without removing them", async () => {
    await withFixture(async fixture => {
      await install({ root: fixture.root, revision: FIXTURE_HEAD }, fixture.deps);

      const extra = join(fixture.root, "user-added.txt");
      await writeFile(extra, "keep");
      let inspected = await status({ root: fixture.root });
      expect(inspected.state).toBe("invalid");
      if (inspected.state === "invalid") expect(inspected.reason).toContain("unexpected installed entry");
      await expect(uninstall({ root: fixture.root }, fixture.deps)).rejects.toThrow("changed or foreign");
      expect(await readFile(extra, "utf8")).toBe("keep");
      await rm(extra);

      const artifact = join(fixture.root, "standalone.js");
      await writeFile(artifact, "// changed by user\n");
      inspected = await status({ root: fixture.root });
      expect(inspected.state).toBe("invalid");
      if (inspected.state === "invalid") expect(inspected.reason).toMatch(/size mismatch|hash mismatch/);
      await expect(uninstall({ root: fixture.root }, fixture.deps)).rejects.toThrow("changed or foreign");
      expect(await readFile(artifact, "utf8")).toBe("// changed by user\n");

      await rm(artifact);
      await symlink(join(fixture.root, "LICENSE"), artifact);
      inspected = await status({ root: fixture.root });
      expect(inspected.state).toBe("invalid");
      if (inspected.state === "invalid") expect(inspected.reason).toContain("not a regular file");
      await rm(artifact);

      await writeFile(join(fixture.root, MANIFEST_NAME), "{}\n");
      inspected = await status({ root: fixture.root });
      expect(inspected.state).toBe("invalid");
      if (inspected.state === "invalid") expect(inspected.reason).toContain("not owned");
      await expect(uninstall({ root: fixture.root }, fixture.deps)).rejects.toThrow("changed or foreign");
    });
  });

  test("refuses a symlinked manifest before reading its target", async () => {
    await withFixture(async fixture => {
      await install({ root: fixture.root, revision: FIXTURE_HEAD }, fixture.deps);
      const outside = join(fixture.base, "outside-secret.json");
      await writeFile(outside, JSON.stringify({ secret: "PRIVATE_MANIFEST_CONTENT" }));
      await rm(join(fixture.root, MANIFEST_NAME));
      await symlink(outside, join(fixture.root, MANIFEST_NAME));
      const inspected = await status({ root: fixture.root });
      expect(inspected.state).toBe("invalid");
      if (inspected.state === "invalid") expect(inspected.reason).toBe("install manifest is not a regular file");
      expect(JSON.stringify(inspected)).not.toContain("PRIVATE_MANIFEST_CONTENT");
      await expect(uninstall({ root: fixture.root }, fixture.deps)).rejects.toThrow("changed or foreign");
      expect(JSON.stringify(await readFile(outside, "utf8"))).toContain("PRIVATE_MANIFEST_CONTENT");
    });
  });

  test("refuses overlap with the caller's inherited profile selector", async () => {
    await withFixture(async fixture => {
      const previous = process.env.GJC_CODING_AGENT_DIR;
      process.env.GJC_CODING_AGENT_DIR = fixture.root;
      try {
        const error = await failure(install({ root: fixture.root, revision: FIXTURE_HEAD }, fixture.deps));
        expect(error.message).toContain("selected by the current runtime");
        const safe = await install(
          { root: join(fixture.base, "safe standalone"), revision: FIXTURE_HEAD },
          fixture.deps,
        );
        expect(safe.state).toBe("installed");
      } finally {
        if (previous === undefined) delete process.env.GJC_CODING_AGENT_DIR;
        else process.env.GJC_CODING_AGENT_DIR = previous;
      }
    });
  });

  test("refuses a symlinked dedicated profile marker before reading it", async () => {
    await withFixture(async fixture => {
      const profile = join(fixture.base, "dedicated profile");
      await mkdir(join(profile, "extensions"), { recursive: true });
      const outside = join(fixture.base, "outside-marker.json");
      await writeFile(
        outside,
        JSON.stringify({
          schema: PROFILE_SCHEMA,
          profile: await realpath(profile),
          purpose: "astra-sol-local-validation",
        }),
      );
      await symlink(outside, join(profile, PROFILE_MARKER));
      await expect(assertDedicatedProfile(profile)).rejects.toThrow("marker does not match");
    });
  });

  test("refuses default and live profile destinations", async () => {
    await withFixture(async fixture => {
      const defaultTarget = join(homedir(), ".gjc/agent/standalone");
      const defaultError = await failure(install({ root: defaultTarget, revision: FIXTURE_HEAD }, fixture.deps));
      expect(defaultError.message).toContain("default user agent profile");
      const defaultStatus = await failure(status({ root: defaultTarget }));
      expect(defaultStatus.message).toContain("default user agent profile");

      const child = Bun.spawn([process.execPath, "-e", "process.stdout.write('ready'); setInterval(() => {}, 10000)"], {
        env: { ...process.env, GJC_CODING_AGENT_DIR: fixture.root },
        stdout: "pipe",
        stderr: "pipe",
      });
      try {
        const reader = child.stdout.getReader();
        const ready = await reader.read();
        expect(new TextDecoder().decode(ready.value)).toBe("ready");
        reader.releaseLock();
        const liveError = await failure(install({ root: fixture.root, revision: FIXTURE_HEAD }, fixture.deps));
        expect(liveError.message).toContain("consumed by an operating runtime");
      } finally {
        child.kill();
        await child.exited;
      }
    });
  });
});

describe("uninstall", () => {
  test("does not authorize edited bytes captured after its initial inspection", async () => {
    await withFixture(async fixture => {
      await install({ root: fixture.root, revision: FIXTURE_HEAD }, fixture.deps);
      const artifact = join(fixture.root, "standalone.js");
      await expect(uninstall({ root: fixture.root }, {
        ...fixture.deps,
        checkpoint: async phase => {
          if (phase === "uninstall:inspected") await writeFile(artifact, "USER_EDIT_AFTER_INSPECTION");
        },
      })).rejects.toThrow("changed during removal");
      expect(await readFile(artifact, "utf8")).toBe("USER_EDIT_AFTER_INSPECTION");
      expect((await status({ root: fixture.root })).state).toBe("invalid");
      await expect(lstat(operationPaths(fixture.root).journal)).rejects.toMatchObject({ code: "ENOENT" });
    });
  });

  test("dry-run verifies without removal, interruption is visible, and retry removal is exact", async () => {
    await withFixture(async fixture => {
      await install({ root: fixture.root, revision: FIXTURE_HEAD }, fixture.deps);

      const dry = await uninstall({ root: fixture.root, dryRun: true }, fixture.deps);
      expect(dry.state).toBe("dry-run");
      expect((await status({ root: fixture.root })).state).toBe("installed");

      const rollback = await failure(
        uninstall(
          { root: fixture.root },
          {
            ...fixture.deps,
            checkpoint: async phase => {
              if (phase === "uninstall:quarantined") throw new Error("injected remove failure");
            },
          },
        ),
      );
      expect(rollback.message).toContain("injected remove failure");
      expect((await status({ root: fixture.root })).state).toBe("interrupted");
      const operation = await pendingOperation(fixture.root);
      expect(await readFile(join(operation.entry, "standalone.js"), "utf8")).toBe(DEFAULT_ARTIFACTS["standalone.js"]);

      const removed = await uninstall({ root: fixture.root }, fixture.deps);
      expect(removed.state).toBe("removed");
      expect((await status({ root: fixture.root })).state).toBe("absent");
    });
  });

  test("revalidates the quarantined tree and preserves foreign additions before removal", async () => {
    await withFixture(async fixture => {
      await install({ root: fixture.root, revision: FIXTURE_HEAD }, fixture.deps);
      let quarantine = "";
      const error = await failure(
        uninstall(
          { root: fixture.root },
          {
            ...fixture.deps,
            checkpoint: async phase => {
              if (phase !== "uninstall:quarantined") return;
              quarantine = (await pendingOperation(fixture.root)).entry;
              await writeFile(join(quarantine, "sentinel"), "foreign");
            },
          },
        ),
      );
      expect(error.message).toContain("unknown transaction content");
      expect(await readFile(join(quarantine, "sentinel"), "utf8")).toBe("foreign");
      expect(await readFile(join(quarantine, "LICENSE"), "utf8")).toBe(SOURCE_CONTENT["gjc/LICENSE"]);
      expect((await status({ root: fixture.root })).state).toBe("interrupted");
      await expect(uninstall({ root: fixture.root }, fixture.deps)).rejects.toThrow("unknown transaction content");
      expect(await readFile(join(quarantine, "sentinel"), "utf8")).toBe("foreign");
    });
  });

  test("reports an incomplete remainder honestly and completes verified removal on retry", async () => {
    await withFixture(async fixture => {
      await install({ root: fixture.root, revision: FIXTURE_HEAD }, fixture.deps);
      const error = await failure(
        uninstall(
          { root: fixture.root },
          {
            ...fixture.deps,
            checkpoint: async phase => {
              if (phase === "uninstall:removed-file") throw new Error("injected partial removal");
            },
          },
        ),
      );
      expect(error.message).toContain("injected partial removal");
      expect((await status({ root: fixture.root })).state).toBe("interrupted");
      const operation = await pendingOperation(fixture.root);
      await expect(lstat(join(operation.entry, "LICENSE"))).rejects.toMatchObject({ code: "ENOENT" });
      expect(await readFile(join(operation.entry, "standalone.js"), "utf8")).toBe(DEFAULT_ARTIFACTS["standalone.js"]);
      expect((await uninstall({ root: fixture.root }, fixture.deps)).state).toBe("removed");
      expect((await status({ root: fixture.root })).state).toBe("absent");
    });
  });

  test("reports an absent installation without removing anything", async () => {
    await withFixture(async fixture => {
      const result = await uninstall({ root: fixture.root }, fixture.deps);
      expect(result.state).toBe("absent");
    });
  });
});

describe("run", () => {
  test("verifies hashes, preserves the caller's auth selector, and infers manage.js root", async () => {
    await withFixture(async fixture => {
      await install({ root: fixture.root, revision: FIXTURE_HEAD }, fixture.deps);
      const observed: Array<{
        command: string[];
        env: Record<string, string | undefined>;
      }> = [];
      fixture.deps.env = {
        ...process.env,
        GJC_CODING_AGENT_DIR: fixture.authSelector,
        KEEP_ME: "yes",
      };
      fixture.deps.spawn = async (command, env) => {
        observed.push({ command, env });
        return 0;
      };

      const result = await run({ root: fixture.root, model: "gpt-6.2-astra", prompt: "hello" }, fixture.deps);
      expect(result).toEqual({
        state: "completed",
        root: fixture.root,
        model: "gpt-6.2-astra",
        exit: 0,
      });
      expect(observed).toHaveLength(1);
      expect(observed[0]!.command).toEqual([
        process.execPath,
        join(fixture.root, "standalone.js"),
        "--codex",
        "gpt-6.2-astra",
        "hello",
      ]);
      expect(observed[0]!.env.GJC_CODING_AGENT_DIR).toBe(fixture.authSelector);
      expect(observed[0]!.env.KEEP_ME).toBe("yes");
      expect(observed[0]!.env.OMP_SUPERKIT_INSTALLED_ENTRY).toBe(join(fixture.root, "adapter/index.js"));

      const inferred = await run(
        { model: "gpt-6.2-sol" },
        { ...fixture.deps, scriptPath: join(fixture.root, "manage.js") },
      );
      expect(inferred.root).toBe(fixture.root);
      expect(observed).toHaveLength(2);
      expect(observed[1]!.command).toContain("gpt-6.2-sol");
    });
  });

  test("refuses changed artifacts and bad versions before spawning", async () => {
    await withFixture(async fixture => {
      await install({ root: fixture.root, revision: FIXTURE_HEAD }, fixture.deps);
      let spawns = 0;
      fixture.deps.spawn = async () => {
        spawns += 1;
        return 0;
      };

      const badVersion = await failure(
        run({ root: fixture.root, model: "gpt-6.2-astra" }, { ...fixture.deps, version: async () => "gjc/0.22.1" }),
      );
      expect(badVersion.message).toContain("Requires installed GJC 0.22.2");

      const badModel = await failure(run({ root: fixture.root, model: "gpt-6.1-sol" }, fixture.deps));
      expect(badModel.message).toContain("Select exactly");
      expect(spawns).toBe(0);

      await writeFile(join(fixture.root, "standalone.js"), "// tampered artifact\n");
      const changed = await failure(run({ root: fixture.root, model: "gpt-6.2-astra" }, fixture.deps));
      expect(changed.message).toContain("changed or foreign installation");
      expect(spawns).toBe(0);

      const missingRoot = await failure(
        run({ model: "gpt-6.2-astra" }, { ...fixture.deps, scriptPath: join(fixture.sourceRoot, "gjc/install.ts") }),
      );
      expect(missingRoot.message).toContain("--root is required");
    });
  });
});

describe("manifest fingerprint", () => {
  test("ignores display-only timestamps but covers provenance and hashes", async () => {
    await withFixture(async fixture => {
      await install({ root: fixture.root, revision: FIXTURE_HEAD }, fixture.deps);
      const first = (await status({ root: fixture.root })) as Extract<
        Awaited<ReturnType<typeof status>>,
        { state: "installed" }
      >;
      const changed = structuredClone(first.manifest);
      changed.createdAt = "2000-01-01T00:00:00.000Z";
      expect(manifestFingerprint(changed)).toBe(manifestFingerprint(first.manifest));
      changed.revision = "d".repeat(40);
      expect(manifestFingerprint(changed)).not.toBe(manifestFingerprint(first.manifest));
    });
  });
});
