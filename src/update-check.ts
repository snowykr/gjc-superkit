import { mkdir, open, readFile, readdir, unlink } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { version as installedVersion } from "../package.json";

const repository = "https://github.com/snowykr/gjc-superkit";
const latestRelease = "https://api.github.com/repos/snowykr/gjc-superkit/releases/latest";
const stableTag = /^v?(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

interface Context {
  readonly cwd: string;
  readonly mode: string;
  readonly agent: { readonly kind: "main" | "sub" };
  readonly ui: { notify(message: string, level: "info"): void };
}
export interface UpdateCheckApi {
  on(event: "session_start" | "session_shutdown", handler: (event: unknown, ctx: Context) => void): void;
}

function isStableTag(tag: unknown): tag is string {
  return typeof tag === "string" && tag.length <= 128 && tag.trim() === tag && stableTag.test(tag);
}

type ReleaseRequest = (url: string, options: RequestInit) => Promise<Response>;

async function fetchLatestTag(signal: AbortSignal, request: ReleaseRequest): Promise<string | undefined> {
  const response = await request(latestRelease, {
    signal, credentials: "omit", redirect: "error",
    headers: { Accept: "application/vnd.github+json", "User-Agent": "gjc-superkit-update-check" },
  });
  if (!response.ok) return;
  const release: unknown = await response.json();
  if (typeof release === "object" && release !== null && "tag_name" in release && isStableTag(release.tag_name)
    && "draft" in release && release.draft === false && "prerelease" in release && release.prerelease === false) {
    return release.tag_name;
  }
}

// One request per user cache per UTC day, including failed attempts. Concurrent OMP starts
// cannot both claim the day. Store only the stable tag; a cached update can still be shown at startup.
export async function checkForRelease(cacheDir: string, signal: AbortSignal, request: ReleaseRequest = fetch): Promise<string | undefined> {
  const day = new Date().toISOString().slice(0, 10);
  const path = join(cacheDir, day);
  await mkdir(cacheDir, { recursive: true, mode: 0o700 });
  signal.throwIfAborted();
  let slot;
  try {
    slot = await open(path, "wx", 0o600);
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "EEXIST")) throw error;
  }
  let tag: string | undefined;
  if (slot) {
    try {
      for (const entry of await readdir(cacheDir)) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(entry) && entry < day) await unlink(join(cacheDir, entry));
      }
      tag = await fetchLatestTag(signal, request);
      if (tag) await slot.writeFile(tag);
    } finally {
      await slot.close();
    }
  } else {
    tag = await readFile(path, "utf8");
  }
  if (!isStableTag(tag)) return;
  const version = tag.replace(/^v/, "");
  if (Bun.semver.order(version, installedVersion) <= 0) return;
  return `gjc-superkit update: ${installedVersion} → ${version}\n${repository}/releases/tag/${encodeURIComponent(tag)}`;
}

async function notifyOnStartup(ctx: Context, signal: AbortSignal): Promise<void> {
  const [{ lookup }, { findScopedSettings }] = await Promise.all([
    import("@oh-my-pi/pi-coding-agent/config/registry"),
    import("@oh-my-pi/pi-coding-agent/config/settings"),
  ]);
  const scope = findScopedSettings(ctx.cwd);
  if (!scope || lookup("startup.checkUpdate")?.get(scope) !== true || lookup("models.offline")?.get(scope) === true) return;
  const cache = process.env.XDG_CACHE_HOME || (process.platform === "win32" && process.env.LOCALAPPDATA) || join(homedir(), ".cache");
  const notice = await checkForRelease(join(cache, "gjc-superkit", "releases"), signal);
  if (notice && !signal.aborted) ctx.ui.notify(notice, "info");
}

export function registerUpdateCheck(pi: UpdateCheckApi): void {
  let session: AbortController | undefined;
  pi.on("session_start", (_event, ctx) => {
    if (session || ctx.mode !== "tui" || ctx.agent.kind !== "main") return;
    session = new AbortController();
    const signal = AbortSignal.any([session.signal, AbortSignal.timeout(5_000)]);
    // A best-effort notice must neither delay startup nor warn about offline or unwritable caches.
    void notifyOnStartup(ctx, signal).catch(() => undefined);
  });
  pi.on("session_shutdown", () => session?.abort());
}
