// Safety gate for the local integration harness, never imported by the extension.
import { lstat, readFile, readdir, realpath } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, normalize, parse, relative, resolve } from "node:path";

export const PROFILE_MARKER = ".omp-superkit-standalone-profile.json";
export const PROFILE_SCHEMA = "omp-superkit.gjc.standalone.v1";

async function canonical(path: string): Promise<string> {
  let existing = resolve(path);
  const suffix: string[] = [];
  for (;;) {
    try { return join(await realpath(existing), ...suffix.reverse()); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw new Error("Cannot verify a profile path boundary");
      const entry = await lstat(existing).catch(error => {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
        throw new Error("Cannot verify a profile path boundary");
      });
      if (entry || dirname(existing) === existing) throw new Error("Cannot verify a profile path boundary");
      suffix.push(basename(existing));
      existing = dirname(existing);
    }
  }
}

function configNames(selectors: Record<string, string | undefined>): string[] {
  // GJC v0.22.2 utils/dirs.ts joins even absolute-looking names under home.
  // Include every possible fallback, without reading foreign dotenv/config provenance.
  return [
    ".gjc",
    ...[selectors.GJC_CONFIG_DIR, selectors.PI_CONFIG_DIR]
      .map(value => value?.trim())
      .filter((value): value is string => Boolean(value) && !normalize(value!).split(/[\\/]/).includes("..")),
  ];
}

function overlaps(first: string, second: string): boolean {
  const within = (root: string, path: string) => {
    const part = relative(root, path);
    return part === "" || (!isAbsolute(part) && part !== ".." && !part.startsWith("../"));
  };
  return within(first, second) || within(second, first);
}

function currentProfileSelectors(): string[] {
  return [process.env.GJC_CODING_AGENT_DIR, process.env.PI_CODING_AGENT_DIR]
    .map(value => value?.trim())
    .filter((value): value is string => Boolean(value))
    .map(value => (isAbsolute(value) ? value : resolve(value)));
}

/** GJC 0.22.2 Linux NSS lookup, without its environment-derived userInfo fallback. */
export function trustedAccountHome(): string {
  try {
    if (process.platform !== "linux" || !process.geteuid) throw new Error();
    const uid = process.geteuid();
    const result = Bun.spawnSync({
      cmd: ["getent", "passwd", String(uid)],
      env: { PATH: "/usr/bin:/bin:/usr/sbin:/sbin", LC_ALL: "C" },
      timeout: 5000,
      stdout: "pipe", stderr: "pipe",
    });
    if (result.exitCode !== 0) throw new Error();
    const lines = new TextDecoder().decode(result.stdout).trimEnd().split("\n");
    const fields = lines[0]?.split(":");
    const home = fields?.[5];
    if (lines.length !== 1 || fields?.length !== 7 || fields[2] !== String(uid)
      || !home || !isAbsolute(home) || resolve(home) === parse(home).root) throw new Error();
    return resolve(home);
  } catch {
    throw new Error("Cannot determine the trusted account home directory");
  }
}

async function assertNotDefaultProfileOverlap(selected: string): Promise<void> {
  const launchedHome = homedir();
  let accountHome: string;
  try {
    accountHome = trustedAccountHome();
  } catch {
    throw new Error("Cannot determine the trusted account home directory");
  }
  // A project dotenv HOME can replace the runtime home while the account default
  // stays under the OS account home, so both variants must stay protected.
  const defaultHomes = launchedHome === accountHome ? [launchedHome] : [launchedHome, accountHome];
  const defaults = defaultHomes.flatMap(home => configNames(process.env).map(name => join(home, name, "agent")));
  for (const path of defaults) {
    if (overlaps(selected, await canonical(path))) throw new Error("Refusing a default user agent profile");
  }
  for (const path of currentProfileSelectors()) {
    if (overlaps(selected, await canonical(path)))
      throw new Error("Refusing a profile selected by the current runtime");
  }
}

/** Recheck transient process-start/exit EACCES, but never admit an unreadable live profile. */
export async function readRuntimeProfileSelectors(
  readEnvironment: () => Promise<string>,
  readProcessState?: () => Promise<string>,
): Promise<Record<string, string> | undefined> {
  // Only an exact kernel state line proves termination; anything else keeps the refusal.
  const terminated = async (): Promise<boolean> => {
    if (!readProcessState) return false;
    let status: string;
    try {
      status = await readProcessState();
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      return code === "ENOENT" || code === "ESRCH";
    }
    return /^State:\s+[ZX](?:\s|$)/m.test(status);
  };
  for (let attempt = 0; attempt < 3; attempt++) {
    let contents: string;
    try {
      contents = await readEnvironment();
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === "ENOENT" || code === "ESRCH") return undefined;
      if (code === "EACCES") {
        if (await terminated()) return undefined;
        if (attempt < 2) {
          await Bun.sleep(10);
          continue;
        }
      }
      throw new Error("Cannot verify an operating runtime's profile boundary");
    }
    const selectors: Record<string, string> = {};
    for (const pair of contents.split("\0")) {
      const equals = pair.indexOf("=");
      if (equals < 1) continue;
      const key = pair.slice(0, equals);
      if (["HOME", "GJC_CODING_AGENT_DIR", "GJC_CONFIG_DIR", "PI_CODING_AGENT_DIR", "PI_CONFIG_DIR"].includes(key)) {
        selectors[key] = pair.slice(equals + 1);
      }
    }
    return selectors;
  }
  throw new Error("Cannot verify an operating runtime's profile boundary");
}

/** Scan only data-free process/profile selectors for an overlapping operating runtime. */
async function assertNotLiveProfileOverlap(selected: string): Promise<number> {
  let readableRuntimeProcesses = 0;
  for (const pid of await readdir("/proc")) {
    if (!/^\d+$/.test(pid) || Number(pid) === process.pid) continue;
    let name: string;
    try {
      name = (await readFile(`/proc/${pid}/comm`, "utf8")).trim();
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
      throw new Error("Cannot verify process identity for standalone profile isolation");
    }
    if (!/^(?:gjc|bun|gajaeway)/i.test(name)) continue;
    const selectors = await readRuntimeProfileSelectors(
      () => readFile(`/proc/${pid}/environ`, "utf8"),
      () => readFile(`/proc/${pid}/status`, "utf8"),
    );
    if (!selectors) continue;
    if (!selectors.HOME) throw new Error("Cannot determine an operating runtime's profile home");
    const candidates = configNames(selectors).map(name => join(selectors.HOME!, name, "agent"));
    for (let candidate of [selectors.GJC_CODING_AGENT_DIR, selectors.PI_CODING_AGENT_DIR]) {
      if (!candidate) continue;
      if (!isAbsolute(candidate)) {
        try {
          candidate = resolve(await realpath(`/proc/${pid}/cwd`), candidate);
        } catch {
          throw new Error("Cannot resolve an operating runtime's relative profile");
        }
      }
      candidates.push(candidate);
    }
    readableRuntimeProcesses += 1;
    for (const candidate of candidates) {
      if (overlaps(selected, await canonical(candidate)))
        throw new Error("Refusing a profile consumed by an operating runtime");
    }
  }
  return readableRuntimeProcesses;
}

/**
 * Default/live profile overlap guard for a standalone destination. It intentionally
 * reads no marker so a not-yet-existing destination can be validated safely.
 */
export async function assertNoProfileOverlap(target: string): Promise<{ readableRuntimeProcesses: number }> {
  const selected = await canonical(target);
  await assertNotDefaultProfileOverlap(selected);
  return { readableRuntimeProcesses: await assertNotLiveProfileOverlap(selected) };
}

/** Read only our marker and data-free process/profile selectors, never configs or credentials. */
export async function assertDedicatedProfile(profile: string): Promise<{ readableRuntimeProcesses: number }> {
  if (!isAbsolute(profile)) throw new Error("Dedicated profile must be absolute");
  const selected = await canonical(profile);
  await assertNotDefaultProfileOverlap(selected);
  const markerPath = join(selected, PROFILE_MARKER);
  const markerEntry = await lstat(markerPath).catch(error => {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  });
  if (!markerEntry || markerEntry.isSymbolicLink() || !markerEntry.isFile()) {
    throw new Error("Dedicated assignment profile marker does not match");
  }
  const marker = JSON.parse(await readFile(markerPath, "utf8"));
  if (
    marker.schema !== PROFILE_SCHEMA ||
    marker.profile !== selected ||
    marker.purpose !== "astra-sol-local-validation"
  ) {
    throw new Error("Dedicated assignment profile marker does not match");
  }
  const extensions = join(selected, "extensions");
  const extensionDirectory = await lstat(extensions);
  if (
    !extensionDirectory.isDirectory() ||
    extensionDirectory.isSymbolicLink() ||
    (await realpath(extensions)) !== extensions
  ) {
    throw new Error("Refusing a redirected extensions directory");
  }
  const readableRuntimeProcesses = await assertNotLiveProfileOverlap(selected);
  return { readableRuntimeProcesses };
}
