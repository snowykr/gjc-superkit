// Run: bun run test:host:release (downloads the latest official stock OMP).
// Requires macOS. OMP runs under sandbox-exec without network access.
import { strict as assert } from "node:assert";
import { once } from "node:events";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import manifest from "../package.json";
import { startupStatus } from "./fixtures/github-release-transport";
import { withLatestStockOmp } from "./fixtures/latest-stock-omp";

assert.equal(process.platform, "darwin", "this check requires macOS network isolation");
const fixture = fileURLToPath(new URL("./fixtures/github-release-transport.ts", import.meta.url));
const entries = manifest.omp.extensions.flatMap(entry => ["-e", fileURLToPath(new URL(`../${entry}`, import.meta.url))]);
const latest = `${Number(manifest.version.split(".")[0]) + 1}.2.3`;
const tag = `v${latest}`;
const noticePrefix = "gjc-superkit update:";
const notice = `${noticePrefix} ${manifest.version} → ${latest}`;
const link = `https://github.com/snowykr/gjc-superkit/releases/tag/${tag}`;
const root = mkdtempSync(join(tmpdir(), "gjc-github-release-tui-"));
const baseEnv = { PATH: "/usr/bin:/bin", LANG: "en_US.UTF-8", TERM: "xterm-256color" };

async function check(command: readonly string[], name: "enabled" | "offline" | "disabled"): Promise<void> {
  const work = join(root, name);
  const home = join(work, "home");
  const cwd = join(work, "workspace");
  const config = join(work, "settings.yml");
  const trace = join(work, "requests");
  mkdirSync(home, { recursive: true });
  mkdirSync(cwd);
  writeFileSync(trace, "");
  writeFileSync(`${trace}.stop`, "");
  writeFileSync(config, [
    "startup:", "  setupWizard: false", ...(name === "disabled" ? ["  checkUpdate: false"] : []),
    "composer:", "  predictions: false", "memory:", "  backend: off", "",
  ].join("\n"));
  const env = {
    ...baseEnv, HOME: home, USERPROFILE: home, TMPDIR: work, PI_CODING_AGENT_DIR: join(home, "agent"),
    XDG_CONFIG_HOME: join(home, "config"), XDG_CACHE_HOME: join(home, "cache"),
    XDG_DATA_HOME: join(home, "data"), XDG_STATE_HOME: join(home, "state"), LOCALAPPDATA: join(home, "local"),
    SUPERKIT_RELEASE_TEST_TRACE: trace, SUPERKIT_RELEASE_TEST_TAG: tag,
  };

  let output = "";
  const decoder = new TextDecoder();
  const ready = Promise.withResolvers<void>();
  const terminal = new Bun.Terminal({
    cols: 160, rows: 32,
    data(_terminal, bytes) {
      output = (output + decoder.decode(bytes, { stream: true })).slice(-16000);
      const text = Bun.stripANSI(output);
      if (text.includes(startupStatus) && (name !== "enabled" || (text.includes(notice) && text.includes(link)))) {
        ready.resolve();
      }
    },
  });
  let child: Bun.Subprocess | undefined;
  try {
    // OMP's postmortem cleanup alone has a 10 s deadline plus a stdout drain.
    child = Bun.spawn([
      ...command, "--no-extensions", ...entries, "-e", fixture, "--cwd", cwd, "--config", config,
      "--no-skills", "--no-rules", "--no-title", "--no-session", "--no-lsp", "--no-prewalk",
      ...(name === "offline" ? ["--offline"] : []),
    ], { cwd, terminal, env, timeout: 30000, killSignal: "SIGKILL" });
    assert(await Promise.race([ready.promise.then(() => true), child.exited.then(() => false)]),
      `${name}: stock OMP exited or timed out before rendering the expected startup state`);
    if (name !== "enabled") {
      // The marker follows Superkit's session_start. Observe the entire five-second
      // request budget before shutdown can cancel a check that should never have run.
      await Promise.race([
        once(AbortSignal.timeout(5_000), "abort"),
        child.exited.then(() => { throw new Error(`${name}: OMP exited during the opt-out observation`); }),
      ]);
    }
    // End the idle session via OMP's shutdown handler, without submitting editor input.
    writeFileSync(`${trace}.stop`, "shutdown");
    assert.equal(await child.exited, 0, `${name}: OMP must shut down cleanly`);
    assert.equal(readFileSync(trace, "utf8"), name === "enabled" ? "GET\n" : "", `${name}: unexpected release request trace`);
    if (name !== "enabled") {
      assert(!Bun.stripANSI(output).includes(noticePrefix), `${name}: a release notice was rendered`);
    }
    console.log(`${name}: ${name === "enabled" ? `${notice} ${link}` : "no release request or rendered notice"}`);
  } catch (error) {
    console.error(`${name} terminal output:\n${Bun.stripANSI(output)}`);
    throw error;
  } finally {
    try {
      if (child?.exitCode === null) child.kill("SIGKILL");
      await child?.exited;
    } finally {
      terminal.close();
    }
  }
}

try {
  await withLatestStockOmp(async (binary, expectedVersion) => {
    // No un-sandboxed fallback, including for the version probe.
    const command = ["/usr/bin/sandbox-exec", "-p", "(version 1) (allow default) (deny network*)", binary];
    const version = Bun.spawnSync([...command, "--version"], {
      cwd: root, env: { ...baseEnv, HOME: root, TMPDIR: root }, timeout: 5000, killSignal: "SIGKILL",
    });
    assert.equal(version.exitCode, 0, version.stderr.toString());
    assert.equal(version.stdout.toString().trim().replace(/^omp[ /]/i, ""), expectedVersion);
    for (const name of ["enabled", "offline", "disabled"] as const) await check(command, name);
  });
} finally {
  rmSync(root, { recursive: true, force: true });
}
