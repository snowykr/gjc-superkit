import { expect, test } from "bun:test";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { resolveSafeDocPath, scaffold } from "../../skills/super-plan/scripts/scaffold-plan.mjs";

const root = resolve(import.meta.dir, "../../skills");

test("plan scaffolding uses doc, preserves existing files and rejects unsafe paths", async () => {
  const cwd = mkdtempSync(join(tmpdir(), "workflow-doc-"));
  try {
    mkdirSync(join(cwd, "doc"));
    writeFileSync(join(cwd, "doc/guide.md"), "Existing documentation");
    const options = { slug: "storage", intent: "clear", reviewRequired: true };
    const draftPath = join("doc", "drafts", "storage.md");
    const planPath = join("doc", "plans", "storage.md");
    expect(await scaffold(cwd, { ...options, draftOnly: true })).toEqual([{ relPath: draftPath, status: "created" }]);
    expect(existsSync(join(cwd, "doc/plans"))).toBe(false);
    expect(readFileSync(join(cwd, "doc/drafts/storage.md"), "utf8").match(/^plan_path: (.+)$/m)?.[1]).toBe("doc/plans/storage.md");
    expect(await scaffold(cwd, options)).toEqual([{ relPath: draftPath, status: "exists" }, { relPath: planPath, status: "created" }]);
    expect((await scaffold(cwd, options)).every(result => result.status === "exists")).toBe(true);
    expect(readFileSync(join(cwd, "doc/guide.md"), "utf8")).toBe("Existing documentation");
    expect(existsSync(join(cwd, ".omo"))).toBe(false);
    for (const path of ["../doc/plans/escape.md", "src/doc/plans/escape.md", "doc/../escape.md", ".omo/plans/old.md", "doc/plans/invalid.json"]) expect(() => resolveSafeDocPath(cwd, path)).toThrow();
    const cli = Bun.spawnSync(["node", join(root, "super-plan/scripts/scaffold-plan.mjs"), "storage", "--stdout", "--review-required"], { cwd });
    expect(cli.exitCode).toBe(0);
    const output = JSON.parse(cli.stdout.toString());
    expect(output.draft.path).toBe(draftPath);
    expect(output.plan.path).toBe(planPath);
    rmSync(join(cwd, "doc/plans"), { recursive: true });
    mkdirSync(join(cwd, "outside"));
    symlinkSync(join(cwd, "outside"), join(cwd, "doc/plans"));
    await expect(scaffold(cwd, options)).rejects.toThrow(/symlink/);
    expect(readdirSync(join(cwd, "outside"))).toEqual([]);
  } finally { rmSync(cwd, { recursive: true, force: true }); }
});

test("registered skill metadata and relative resource links resolve inside the shipped tree", () => {
  const names = new Set<string>();
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const path = join(root, entry.name, "SKILL.md");
    const source = readFileSync(path, "utf8");
    const name = /^name:\s*["']?([^\r\n"']+)/m.exec(source)?.[1];
    expect(name).toBe(entry.name);
    expect(names.has(name!)).toBe(false);
    names.add(name!);
    expect(/^description:\s*\S/m.test(source)).toBe(true);
  }
  expect(names.has("superstack")).toBe(true);
  expect(lstatSync(join(root, "superstack", "ATTRIBUTION.md")).isFile()).toBe(true);
  for (const path of new Bun.Glob("**/*.md").scanSync({ cwd: root, absolute: true })) {
    const source = readFileSync(path, "utf8").replace(/^(```|~~~)[^\n]*\n[\s\S]*?^\1[^\n]*$/gm, "").replace(/`[^`\n]*`/g, "");
    for (const match of source.matchAll(/\[[^\]\n]*\]\(([^\s)]+)(?:\s+"[^"]*")?\)/g)) {
      const target = match[1].split("#")[0];
      if (!target || /^[a-z][a-z\d+.-]*:/i.test(target) || target.startsWith("/")) continue;
      expect({ path, target, exists: existsSync(resolve(dirname(path), decodeURIComponent(target))) }).toEqual({ path, target, exists: true });
    }
  }
});

test("workflow templates resolve the matching SUPER skill resources", () => {
  for (const command of ["superstack", "super-plan", "super-run", "super-loop", "super-research", "super-graph"]) {
    const template = new URL(`../../prompts/${command}.md`, import.meta.url);
    const source = readFileSync(template, "utf8");
    const target = source.split("`")[1];
    expect(target).toBe(`../skills/${command}/SKILL.md`);
    expect(lstatSync(new URL(target, template)).isFile()).toBe(true);
  }
});

test("SUPER Loop and Research CLI entry points run under Node", () => {
  const cwd = mkdtempSync(join(tmpdir(), "super-cli-"));
  try {
    writeFileSync(join(cwd, "inputs.json"), JSON.stringify(["evidence.txt"]));
    writeFileSync(join(cwd, "evidence.txt"), "Relevant input.");
    const cases = [
      {
        path: "super-loop/scripts/verify-state.mjs",
        args: ["snapshot-files", "inputs.json"],
        output: { tree: "explicit-files", capture_inputs: ["evidence.txt"] },
      },
      {
        path: "super-research/scripts/report-tools.mjs",
        args: ["--help", "--json"],
        output: { commands: expect.arrayContaining(["fact verify", "outcome verify"]) },
      },
    ] as const;
    for (const { path, args, output } of cases) {
      const script = join(root, path);
      expect(lstatSync(script).isFile()).toBe(true); // npm does not include symlinks
      const result = Bun.spawnSync(["node", script, ...args], { cwd });
      expect({ path, status: result.exitCode, stderr: result.stderr.toString() }).toEqual({ path, status: 0, stderr: "" });
      expect(JSON.parse(result.stdout.toString())).toMatchObject(output);
    }
  } finally { rmSync(cwd, { recursive: true, force: true }); }
});

test("shipped TUI evidence CLI measures ANSI CJK widths and rejects invalid dimensions", () => {
  const directory = mkdtempSync(join(tmpdir(), "omo-skill-cli-"));
  try {
    const capture = join(directory, "capture.txt");
    writeFileSync(capture, "\u001b[31m한글\u001b[0m\nabcde\n");
    const result = Bun.spawnSync(["node", "skills/visual-qa/scripts/visual-qa.mjs", "tui-check", capture, "--cols", "4"]);
    expect(result.exitCode).toBe(0);
    const data: unknown = JSON.parse(result.stdout.toString());
    expect(data).toMatchObject({ maxWidth: 5, lineWidths: [4, 5], overflowLines: [{ line: 2, width: 5 }], wideCharColumns: [0, 2], hasAnsi: true });
    const invalid = Bun.spawnSync(["node", "skills/visual-qa/scripts/visual-qa.mjs", "tui-check", capture, "--cols", "0"]);
    expect(invalid.exitCode).toBe(1);
    const png = join(directory, "pixel.png");
    writeFileSync(png, Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==", "base64"));
    const identical = Bun.spawnSync(["node", "skills/visual-qa/scripts/visual-qa.mjs", "image-diff", png, png]);
    expect(identical.exitCode).toBe(0);
    expect(JSON.parse(identical.stdout.toString())).toMatchObject({ dimensionsMatch: true, totalPixels: 1, diffPixels: 0, similarityScore: 100, alphaChannelIntact: true });
    writeFileSync(capture, "not a PNG");
    const malformed = Bun.spawnSync(["node", "skills/visual-qa/scripts/visual-qa.mjs", "image-diff", capture, capture]);
    expect(malformed.exitCode).toBe(1);
  } finally { rmSync(directory, { recursive: true, force: true }); }
});
