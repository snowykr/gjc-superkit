import { strictEqual } from "node:assert";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, test } from "bun:test";
import { name } from "../../package.json";

test("the packed OMP and GJC extensions close over the removed Google AI Ultra provider", async () => {
  const cwd = mkdtempSync(join(tmpdir(), "omp-superkit-pack-"));
  try {
    const runBun = (dir: string, ...args: string[]) => Bun.spawnSync([process.execPath, ...args], {
      cwd: dir,
      env: { SystemRoot: process.env.SystemRoot, HOME: cwd, USERPROFILE: cwd, TMPDIR: cwd, TEMP: cwd, TMP: cwd },
      timeout: 10_000,
    });
    const archive = "omp-superkit.tgz";
    const pack = runBun(join(import.meta.dir, "../.."), "pm", "pack", "--ignore-scripts", "--filename", join(cwd, archive));
    strictEqual(pack.exitCode, 0, `pack:\n${pack.stderr.toString()}`);

    await Bun.write(join(cwd, "package.json"), JSON.stringify({
      private: true,
      dependencies: { [name]: `file:./${archive}` },
    }));
    const install = runBun(cwd, "install", "--offline", "--ignore-scripts", "--no-env-file", "--cache-dir", join(cwd, "cache"));
    strictEqual(install.exitCode, 0, `install:\n${install.stderr.toString()}`);

    const root = join(cwd, "node_modules", name);
    const manifest: {
      readonly omp: { readonly extensions: readonly string[] };
      readonly gjc: { readonly extensions: readonly string[] };
    } = await Bun.file(join(root, "package.json")).json();
    expect(manifest.omp.extensions).not.toHaveLength(0);
    expect(manifest.gjc.extensions).not.toHaveLength(0);
    const entries = [...manifest.omp.extensions, ...manifest.gjc.extensions].map(
      entry => pathToFileURL(join(root, entry)).href,
    );
    // The removed provider must miss as a direct file, a directory default, and a package subpath.
    const removed = [
      pathToFileURL(join(root, "google-ai-ultra/index.ts")).href,
      pathToFileURL(join(root, "google-ai-ultra")).href,
      `${name}/google-ai-ultra`,
      `${name}/google-ai-ultra/index.ts`,
    ];
    const load = runBun(cwd, "--no-install", "--no-env-file", "--eval", `
      import { strictEqual } from "node:assert";
      for (const entry of ${JSON.stringify(entries)}) {
        const extension = await import(entry);
        strictEqual(typeof extension.default, "function", entry);
      }
      for (const specifier of ${JSON.stringify(removed)}) {
        let failure;
        try { await import(specifier); } catch (error) { failure = error; }
        strictEqual(failure?.code, "ERR_MODULE_NOT_FOUND", \`\${specifier}: expected a missing module, received \${failure?.code ?? "success"}\`);
        strictEqual(/Cannot find (?:module|package)/.test(failure?.message ?? ""), true, \`\${specifier}: \${failure?.message}\`);
      }
    `);
    strictEqual(load.exitCode, 0, `import:\n${load.stderr.toString()}`);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}, 35_000);
