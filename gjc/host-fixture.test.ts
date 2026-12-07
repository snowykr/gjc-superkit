import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { chmod, copyFile, lstat, mkdir, mkdtemp, open, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { ensureFixtureRoot, fixtureRoot } from "./host-fixture.ts";

type FixtureModule = typeof import("./host-fixture.ts");

// Copy the real verifier so import.meta.dir resolves to an independently owned
// sandbox. Never replace the prepared official binary or touch a user profile.
async function sandbox(run: (api: FixtureModule, root: string) => Promise<void>): Promise<void> {
  await ensureFixtureRoot({ create: true });
  const root = await mkdtemp(join(fixtureRoot(), "guard-tests-"));
  try {
    await mkdir(join(root, "gjc"));
    const modulePath = join(root, "gjc/host-fixture.ts");
    await copyFile(new URL("./host-fixture.ts", import.meta.url), modulePath);
    const api = (await import(pathToFileURL(modulePath).href)) as FixtureModule;
    await run(api, root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

test("fixture root creation is explicit and preserves existing files", async () => {
  await sandbox(async api => {
    await expect(api.ensureFixtureRoot({ create: false })).rejects.toThrow();
    const root = await api.ensureFixtureRoot({ create: true });
    const marker = join(root, "operator-file.txt");
    await writeFile(marker, "preserve me");
    await api.ensureFixtureRoot({ create: true });
    expect(await readFile(marker, "utf8")).toBe("preserve me");
    expect((await lstat(root)).mode & 0o077).toBe(0);
  });
});

test("redirected fixture roots are refused without touching their targets", async () => {
  await sandbox(async (api, root) => {
    const outside = join(root, "outside");
    await mkdir(outside);
    await writeFile(join(outside, "marker.txt"), "untouched");
    await symlink(outside, api.fixtureRoot());
    await expect(api.ensureFixtureRoot({ create: true })).rejects.toThrow("symlink");
    await expect(api.verifyFixtureBinary()).rejects.toThrow("symlink");
    expect(await readdir(outside)).toEqual(["marker.txt"]);
    expect(await readFile(join(outside, "marker.txt"), "utf8")).toBe("untouched");
  });
});

test("writable fixture roots are refused, not silently repaired", async () => {
  await sandbox(async api => {
    await mkdir(api.fixtureRoot());
    await chmod(api.fixtureRoot(), 0o777);
    await expect(api.ensureFixtureRoot({ create: true })).rejects.toThrow("writable");
    expect((await lstat(api.fixtureRoot())).mode & 0o022).toBe(0o022);
  });
});

test("missing, redirected and wrong-size binaries never reach execution", async () => {
  await sandbox(async (api, root) => {
    await api.ensureFixtureRoot({ create: true });
    await expect(api.verifyFixtureBinary()).rejects.toThrow("missing");
    const outside = join(root, "not-a-host");
    await writeFile(outside, "untrusted");
    await symlink(outside, api.fixtureBinaryPath());
    await expect(api.verifyFixtureBinary()).rejects.toThrow("non-symlink");
    await rm(api.fixtureBinaryPath());
    await writeFile(api.fixtureBinaryPath(), "untrusted");
    await expect(api.verifyFixtureBinary()).rejects.toThrow("byte size");
    expect(await readFile(outside, "utf8")).toBe("untrusted");
  });
});

test("local binary admission rejects unsafe paths and modes before execution", async () => {
  await sandbox(async (api, root) => {
    await expect(api.verifyLocalBinary("relative/gjc")).rejects.toThrow("absolute");
    await expect(api.verifyLocalBinary(join(root, "missing"))).rejects.toThrow();
    await expect(api.verifyLocalBinary(root)).rejects.toThrow("regular non-symlink");
    const path = join(root, "local-gjc");
    const executed = join(root, "must-not-execute");
    await writeFile(path, `#!/bin/sh\nprintf executed > '${executed}'\n`, { mode: 0o600 });
    await expect(api.verifyLocalBinary(path)).rejects.toThrow("executable");
    await chmod(path, 0o722);
    await expect(api.verifyLocalBinary(path)).rejects.toThrow("writable");
    await chmod(path, 0o700);
    const link = join(root, "linked-gjc");
    await symlink(path, link);
    await expect(api.verifyLocalBinary(link)).rejects.toThrow("non-symlink");
    const outside = join(root, "outside");
    await mkdir(outside);
    await symlink(outside, api.fixtureRoot());
    await expect(api.verifyLocalBinary(path)).rejects.toThrow("symlink");
    expect(await Bun.file(executed).exists()).toBe(false);
    expect(await readdir(outside)).toEqual([]);
  });
});

test("explicit local binaries report their actual bytes and version using an isolated probe", async () => {
  await sandbox(async (api, root) => {
    const path = join(root, "local GJC");
    // Synthetic executables test the verifier only; no real GJC binary is
    // modified and the real-process harness never overrides a host version.
    for (const version of ["gjc/0.22.4", "gjc/1.0.0-rc.1+local"]) {
      const source = `#!/bin/sh
[ "$#" -eq 1 ] && [ "$1" = "--version" ] || exit 11
[ "$HOME" -ef "./home" ] || exit 12
[ "$USERPROFILE" = "$HOME" ] || exit 13
[ "$GJC_CODING_AGENT_DIR" -ef "./profile" ] || exit 14
[ "$XDG_CONFIG_HOME" -ef "./xdg-config" ] || exit 15
[ "$XDG_DATA_HOME" -ef "./xdg-data" ] || exit 16
[ "$XDG_STATE_HOME" -ef "./xdg-state" ] || exit 17
[ "$XDG_CACHE_HOME" -ef "./xdg-cache" ] || exit 18
[ "$TMPDIR" -ef "./tmp" ] || exit 19
[ "$GJC_MODEL_PRESET_REGISTRY_DISABLED" = "1" ] || exit 20
printf '%s\\n' '${version}'
`;
      await writeFile(path, source, { mode: 0o700 });
      const binary = await api.verifyLocalBinary(path);
      expect(binary).toEqual({
        selection: "local",
        path,
        sha256: createHash("sha256").update(source).digest("hex"),
        size: Buffer.byteLength(source),
        version,
      });
      expect(await readFile(path, "utf8")).toBe(source);
      expect(await readdir(api.fixtureRoot())).toEqual([]);
    }
  });
});

test("local probes reject malformed versions and nonzero exits and clean up", async () => {
  await sandbox(async (api, root) => {
    const path = join(root, "local-gjc");
    for (const output of ["", "0.22.4", "gjc/0.22.4\\ngjc/0.22.3", "gjc/unknown"]) {
      await writeFile(path, `#!/bin/sh\nprintf '${output}\\n'\n`, { mode: 0o700 });
      await expect(api.verifyLocalBinary(path)).rejects.toThrow("unexpected version string");
      expect(await readdir(api.fixtureRoot())).toEqual([]);
    }
    await writeFile(path, "#!/bin/sh\nexit 7\n", { mode: 0o700 });
    await expect(api.verifyLocalBinary(path)).rejects.toThrow("exited 7");
    expect(await readdir(api.fixtureRoot())).toEqual([]);
  });
});

test("matching byte size cannot bypass the exact release digest", async () => {
  await sandbox(async (api, root) => {
    await api.ensureFixtureRoot({ create: true });
    const executed = join(root, "must-not-execute");
    const file = await open(api.fixtureBinaryPath(), "wx", 0o700);
    try {
      await file.writeFile(`#!/bin/sh\nprintf executed > '${executed}'\n`);
      await file.truncate(api.HOST_BINARY_SIZE);
    } finally {
      await file.close();
    }
    await expect(api.verifyFixtureBinary()).rejects.toThrow("SHA-256");
    expect(await Bun.file(executed).exists()).toBe(false);
  });
});
