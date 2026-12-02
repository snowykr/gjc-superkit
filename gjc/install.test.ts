import { describe, expect, test } from "bun:test";
import { lstat, mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, symlink, writeFile } from "node:fs/promises";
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
  run,
  status,
  uninstall,
  type InstallerDependencies,
  type SourceGit,
} from "./install.ts";
import { assertDedicatedProfile, PROFILE_MARKER, PROFILE_SCHEMA } from "./profile.ts";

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
});

describe("installation lifecycle", () => {
  test("installs, reports status, preserves sibling files, and repeats idempotently", async () => {
    await withFixture(async fixture => {
      const destinationParent = dirname(fixture.root);
      await mkdir(destinationParent, { recursive: true });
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
        await writeFile(join(outdir, "partial.tmp"), "partial");
        throw new Error("injected build failure");
      };
      const error = await failure(install({ root: fixture.root, revision: FIXTURE_HEAD }, fixture.deps));
      expect(error.message).toContain("injected build failure");
      await expect(lstat(fixture.root)).rejects.toMatchObject({ code: "ENOENT" });
      const entries = await readdir(dirname(fixture.root)).catch(() => [] as string[]);
      expect(entries.filter(name => name.includes(".install-"))).toEqual([]);
    });
  });

  test("partial publication preserves unknown content and removes only verified files", async () => {
    await withFixture(async fixture => {
      fixture.deps.build = async ({ outdir }) => {
        await fakeBuilder()({ outdir });
        await writeFile(join(outdir, "user-added.tmp"), "preserve");
      };
      const error = await failure(install({ root: fixture.root, revision: FIXTURE_HEAD }, fixture.deps));
      expect(error.message).toContain("Published installation failed verification");
      expect(error.message).toContain("preserved partial or foreign content");
      expect(await readFile(join(fixture.root, "user-added.tmp"), "utf8")).toBe("preserve");
      await expect(lstat(join(fixture.root, "standalone.js"))).rejects.toMatchObject({ code: "ENOENT" });
      expect((await status({ root: fixture.root })).state).toBe("invalid");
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
      for (const stem of ["index", "behavior", "profile", "host-check", "install"]) {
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
  test("dry-run verifies without removal, rollback preserves, and removal is exact", async () => {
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
            removeTree: async () => {
              throw new Error("injected remove failure");
            },
          },
        ),
      );
      expect(rollback.message).toContain("preserved");
      expect((await status({ root: fixture.root })).state).toBe("installed");

      const removed = await uninstall({ root: fixture.root }, fixture.deps);
      expect(removed.state).toBe("removed");
      expect((await status({ root: fixture.root })).state).toBe("absent");
    });
  });

  test("revalidates the quarantined tree and preserves foreign additions before removal", async () => {
    await withFixture(async fixture => {
      await install({ root: fixture.root, revision: FIXTURE_HEAD }, fixture.deps);
      let removals = 0;
      const error = await failure(
        uninstall(
          { root: fixture.root },
          {
            ...fixture.deps,
            renamePath: async (from, to) => {
              if (from === fixture.root) await writeFile(join(from, "sentinel"), "foreign");
              await rename(from, to);
            },
            removeTree: async () => {
              removals += 1;
            },
          },
        ),
      );
      expect(error.message).toContain("changed during removal");
      expect(removals).toBe(0);
      expect(await readFile(join(fixture.root, "sentinel"), "utf8")).toBe("foreign");
      expect((await status({ root: fixture.root })).state).toBe("invalid");
    });
  });

  test("reports an incomplete remainder honestly after partial removal failure", async () => {
    await withFixture(async fixture => {
      await install({ root: fixture.root, revision: FIXTURE_HEAD }, fixture.deps);
      const error = await failure(
        uninstall(
          { root: fixture.root },
          {
            ...fixture.deps,
            removeTree: async quarantine => {
              await rm(join(quarantine, "LICENSE"));
              throw new Error("injected partial removal");
            },
          },
        ),
      );
      expect(error.message).toContain("incomplete or quarantined");
      expect((await status({ root: fixture.root })).state).toBe("invalid");
      await expect(lstat(fixture.root)).resolves.toBeDefined();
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
