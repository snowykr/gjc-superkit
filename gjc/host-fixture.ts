// Fixture-only verification for the pinned official release or an explicitly
// supplied local GJC binary. Profiles and probes stay under the checkout's
// ignored .gjc-native-fixture directory; no user profile is read or installed.
import { strict as assert } from "node:assert";
import { constants } from "node:fs";
import { access, lstat, mkdir, mkdtemp, rm } from "node:fs/promises";
import { dirname, isAbsolute, join, resolve } from "node:path";

export const HOST_GJC_VERSION = "0.22.3";
export const HOST_FIXTURE_DIR = ".gjc-native-fixture";
export const HOST_BINARY_NAME = "gjc-linux-x64";
export const HOST_BINARY_SHA256 = "ba17485c3ef0cb53582c3d2971117458c3e0631e3c7081ce3ed93aaf60806a4b";
export const HOST_BINARY_SIZE = 164_377_800;
export const HOST_BINARY_URL =
  "https://github.com/Yeachan-Heo/gajae-code/releases/download/v0.22.3/gjc-linux-x64";

/** Deliberately static: neither the fixture nor its version probe needs an inherited PATH. */
const FIXTURE_PATH = "/usr/local/bin:/usr/bin:/bin";

export interface VerifiedFixtureBinary {
  selection: "pinned-release" | "local";
  path: string;
  sha256: string;
  size: number;
  version: string;
}

/** Only the pinned release asset is Linux x64 specific. */
export function assertFixturePlatform(): void {
  assert(
    process.platform === "linux" && process.arch === "x64",
    `The pinned GJC host fixture supports linux-x64 only; this host is ${process.platform}-${process.arch}.`,
  );
}

export function fixtureRoot(): string {
  return resolve(import.meta.dir, "..", HOST_FIXTURE_DIR);
}

export function fixtureBinaryPath(): string {
  return join(fixtureRoot(), HOST_BINARY_NAME);
}

/**
 * Refuse a fixture root that is a symlink, foreign-owned, or writable by
 * another user before reading the binary or creating any child directory.
 * The optional create path is mode 0700; an existing directory is never
 * chmodded or replaced.
 */
export async function ensureFixtureRoot(options: { create: boolean }): Promise<string> {
  const root = fixtureRoot();
  let info;
  try {
    info = await lstat(root);
  } catch (error) {
    if ((error as { code?: unknown }).code !== "ENOENT" || !options.create) throw error;
    await mkdir(root, { recursive: true, mode: 0o700 });
    info = await lstat(root);
  }
  assert(info.isDirectory() && !info.isSymbolicLink(), "Fixture root must be a real directory, not a symlink.");
  assert.equal(info.uid, process.getuid?.(), "Fixture root must be owned by the current user.");
  assert.equal((info.mode & 0o022) === 0, true, "Fixture root must not be writable by group or other users.");
  return root;
}

export async function sha256File(path: string): Promise<string> {
  const hasher = new Bun.CryptoHasher("sha256");
  for await (const chunk of Bun.file(path).stream()) hasher.update(chunk);
  return hasher.digest("hex");
}

async function readBinaryVersion(path: string): Promise<string> {
  const probeRoot = await mkdtemp(join(fixtureRoot(), "version-probe-"));
  const home = join(probeRoot, "home");
  const profile = join(probeRoot, "profile");
  const xdgConfig = join(probeRoot, "xdg-config");
  const xdgData = join(probeRoot, "xdg-data");
  const xdgState = join(probeRoot, "xdg-state");
  const xdgCache = join(probeRoot, "xdg-cache");
  const temporary = join(probeRoot, "tmp");
  let primary: unknown;
  try {
    await Promise.all([
      mkdir(home, { mode: 0o700 }),
      mkdir(profile, { mode: 0o700 }),
      mkdir(xdgConfig, { mode: 0o700 }),
      mkdir(xdgData, { mode: 0o700 }),
      mkdir(xdgState, { mode: 0o700 }),
      mkdir(xdgCache, { mode: 0o700 }),
      mkdir(temporary, { mode: 0o700 }),
    ]);
    const child = Bun.spawn([path, "--version"], {
      cwd: probeRoot,
      env: {
        PATH: FIXTURE_PATH,
        HOME: home,
        USERPROFILE: home,
        GJC_CODING_AGENT_DIR: profile,
        XDG_CONFIG_HOME: xdgConfig,
        XDG_DATA_HOME: xdgData,
        XDG_STATE_HOME: xdgState,
        XDG_CACHE_HOME: xdgCache,
        TMPDIR: temporary,
        GJC_MODEL_PRESET_REGISTRY_DISABLED: "1",
        GJC_UI_LANGUAGE: "en",
        NO_COLOR: "1",
      },
      stdin: "ignore",
      stdout: "pipe",
      stderr: "pipe",
    });
    const timer = setTimeout(() => child.kill(), 15_000);
    try {
      const [stdout, stderr, exit] = await Promise.all([
        new Response(child.stdout).text(),
        new Response(child.stderr).text(),
        child.exited,
      ]);
      assert(exit === 0, `GJC fixture version probe exited ${exit} (stderr bytes ${stderr.length}).`);
      const version = stdout.trim();
      assert(
        version.length < 200 && /^gjc\/\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(version),
        "GJC fixture returned an unexpected version string.",
      );
      return version;
    } finally {
      clearTimeout(timer);
    }
  } catch (error) {
    primary = error;
    throw error;
  } finally {
    try {
      await rm(probeRoot, { recursive: true, force: true });
    } catch (cleanupError) {
      if (primary !== undefined) {
        throw new AggregateError([primary, cleanupError], "Fixture version probe and cleanup both failed.");
      }
      throw cleanupError;
    }
  }
}

/**
 * Verify exact bytes before any execution, then the released version string.
 * A missing, symlinked, oversized, or mismatched file is refused rather than
 * replaced; prepare-host.ts is the only writer.
 */
export async function verifyFixtureBinary(): Promise<VerifiedFixtureBinary> {
  await ensureFixtureRoot({ create: false });
  const path = fixtureBinaryPath();
  let info;
  try {
    info = await lstat(path);
  } catch (error) {
    if ((error as { code?: unknown }).code !== "ENOENT") throw error;
    throw new Error(
      `Pinned GJC fixture binary is missing at ${HOST_FIXTURE_DIR}/${HOST_BINARY_NAME}; run bun gjc/prepare-host.ts first.`,
    );
  }
  assert(info.isFile() && !info.isSymbolicLink(), "Pinned GJC fixture binary must be a regular non-symlink file.");
  assert.equal(info.size, HOST_BINARY_SIZE, "Pinned GJC fixture binary byte size does not match the exact release asset.");
  const sha256 = await sha256File(path);
  assert.equal(sha256, HOST_BINARY_SHA256, "Pinned GJC fixture binary SHA-256 does not match the exact release asset.");
  // Refuse unsupported hosts only after integrity checks so those guards can
  // be exercised on every platform. Never execute this Linux asset elsewhere.
  assertFixturePlatform();
  const version = await readBinaryVersion(path);
  assert.equal(version, `gjc/${HOST_GJC_VERSION}`, "Pinned GJC fixture binary reported an unexpected version.");
  return { selection: "pinned-release", path, sha256, size: info.size, version };
}

export function assertLocalBinaryPath(path: string): void {
  assert(isAbsolute(path) && !/[\0\r\n]/.test(path), "Local GJC binary path must be absolute and contain no NUL or newline.");
}

/** Explicit opt-in trusts an operator-owned executable, not the pinned digest. */
export async function verifyLocalBinary(path: string): Promise<VerifiedFixtureBinary> {
  assertLocalBinaryPath(path);
  const info = await lstat(path);
  assert(info.isFile() && !info.isSymbolicLink(), "Local GJC binary must be a regular non-symlink file.");
  assert.equal(info.uid, process.getuid?.(), "Local GJC binary must be owned by the current user.");
  assert.equal((info.mode & 0o022) === 0, true, "Local GJC binary must not be writable by group or other users.");
  assert((info.mode & 0o100) !== 0, "Local GJC binary must be executable by its owner.");
  await access(path, constants.X_OK);
  const sha256 = await sha256File(path);
  await ensureFixtureRoot({ create: true });
  const version = await readBinaryVersion(path);
  return { selection: "local", path, sha256, size: info.size, version };
}

export function relativeFixturePath(path: string): string {
  return resolve(path).slice(dirname(fixtureRoot()).length + 1);
}
