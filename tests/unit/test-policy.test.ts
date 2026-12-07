import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const checker = resolve(import.meta.dir, "../../skills/programming/scripts/typescript/check-test-junk.ts");
const focusedTest = readFileSync(new URL("../fixtures/focused-test.txt", import.meta.url));

type LintResult = { readonly findings: ReadonlyArray<{ readonly file: string; readonly rule: string }> };

test("Git-scoped lint rejects focused tests without a justified exception and ignores generated files", () => {
  const cwd = mkdtempSync(join(tmpdir(), "test-policy-"));
  const git = (...args: readonly string[]) => {
    const result = Bun.spawnSync(["git", ...args], { cwd });
    expect(result.exitCode, result.stderr.toString()).toBe(0);
  };
  const lint = () => Bun.spawnSync([process.execPath, checker, "--json", "--git-files", "."], { cwd });
  try {
    git("init", "--quiet");
    writeFileSync(join(cwd, ".gitignore"), "generated.test.ts\n");
    writeFileSync(join(cwd, "generated.test.ts"), focusedTest);
    writeFileSync(join(cwd, "owned.test.ts"), 'test("sample", () => {});\n');
    const withMarker = (marker: string) => `${focusedTest.toString().trimEnd()} // test-junk-ok: ${marker}\n`;
    writeFileSync(join(cwd, "justified.test.ts"), withMarker("focused intentional diagnostic fixture"));
    git("add", ".gitignore", "owned.test.ts");
    const clean = lint();
    expect(clean.exitCode, clean.stderr.toString()).toBe(0);
    const cleanOutput: LintResult = JSON.parse(clean.stdout.toString());
    expect(cleanOutput.findings).toEqual([]);

    writeFileSync(join(cwd, "owned.test.ts"), focusedTest);
    writeFileSync(join(cwd, "new test.test.ts"), withMarker("focused"));
    writeFileSync(join(cwd, "whitespace.test.ts"), withMarker("focused \t"));
    const rejected = lint();
    expect(rejected.exitCode, rejected.stderr.toString()).toBe(1);
    const output: LintResult = JSON.parse(rejected.stdout.toString());
    expect(output.findings.map(({ file, rule }) => ({ file, rule })).sort((a, b) => a.file.localeCompare(b.file)))
      .toEqual([
        { file: "new test.test.ts", rule: "focused" },
        { file: "owned.test.ts", rule: "focused" },
        { file: "whitespace.test.ts", rule: "focused" },
      ]);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
