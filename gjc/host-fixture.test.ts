import { expect, test } from "bun:test";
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
