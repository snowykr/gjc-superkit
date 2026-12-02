// Bun-native installer for the official installed GJC v0.22.2 NO-TOOL
// Astra/Sol standalone artifact directory. This module never reads or copies
// provider credentials, settings, history, or foreign profile contents.
import { constants } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { copyFile, lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, rmdir, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, parse, resolve, sep } from "node:path";
import { assertNoProfileOverlap } from "./profile.ts";

export const INSTALL_SCHEMA = "omp-superkit.gjc.install.v1";
export const INSTALLER_ID = "gjc-superkit-standalone-installer";
export const INSTALL_PURPOSE = "astra-sol-no-tool-standalone";
export const REQUIRED_GJC_VERSION = "0.22.2";
export const PINNED_UPSTREAM_REVISION = "81fbf9dc3356390b7efdc4bb113deec710ddf9dd";
export const MANIFEST_NAME = "manifest.json";

const HEX64 = /^[0-9a-f]{64}$/;
const REVISION = /^[0-9a-f]{40}$/;

/** Bounded runtime inputs hashed before installation and recorded in the manifest. */
export const SOURCE_INPUTS = [
  "gjc/index.ts",
  "gjc/behavior.ts",
  "gjc/host-check.ts",
  "gjc/profile.ts",
  "gjc/install.ts",
  "prompts/models/model-matchers.js",
  "gjc/LICENSE",
  "prompts/models/LICENSE",
] as const;

export const ARTIFACT_SPECS = [
  { path: "adapter/index.js", source: "gjc/index.ts" },
  { path: "standalone.js", source: "gjc/host-check.ts" },
  { path: "manage.js", source: "gjc/install.ts" },
  { path: "LICENSE", source: "gjc/LICENSE" },
] as const;

export interface ArtifactRecord {
  path: string;
  sha256: string;
  bytes: number;
  source: { path: string; sha256: string };
}

export interface InstallManifest {
  schema: typeof INSTALL_SCHEMA;
  installer: typeof INSTALLER_ID;
  purpose: typeof INSTALL_PURPOSE;
  root: string;
  revision: string;
  prefixRevision: typeof PINNED_UPSTREAM_REVISION;
  dirty: boolean;
  allowDirty: boolean;
  createdAt: string;
  versions: { bun: string; gjc: string };
  sources: Record<string, string>;
  artifacts: Record<string, ArtifactRecord>;
}

export interface GjcVersionProbe {
  stdout: string;
  stderr?: string;
  exit?: number;
}

export interface SourceGit {
  head(root: string): Promise<string>;
  isAncestor(root: string, revision: string): Promise<boolean>;
  dirty(root: string, paths: readonly string[]): Promise<boolean>;
}

/** Test seams only: the public CLI never accepts bypass flags. */
export interface InstallerDependencies {
  sourceRoot?: string;
  version?: () => Promise<string | GjcVersionProbe>;
  git?: SourceGit;
  build?: (request: { sourceRoot: string; outdir: string }) => Promise<void>;
  now?: () => Date;
  scriptPath?: string;
  env?: Record<string, string | undefined>;
  bunPath?: string;
  spawn?: (command: string[], env: Record<string, string | undefined>, cwd: string) => Promise<number>;
  removeTree?: (path: string) => Promise<void>;
  renamePath?: (from: string, to: string) => Promise<void>;
}

export function defaultInstallRoot(home = homedir()): string {
  return join(home, ".local", "share", "gjc-superkit-standalone");
}

export function parseGjcVersion(output: string): string {
  const match = /^(?:gjc\/)?(\d+\.\d+\.\d+)$/.exec(output.trim());
  if (!match) throw new Error("Cannot verify the installed GJC version format");
  return match[1]!;
}

export function assertRevision(revision: string): string {
  if (!REVISION.test(revision)) throw new Error("--revision must be an exact 40-character lowercase git HEAD");
  return revision;
}

export function assertStandaloneModel(value: string): "gpt-6.2-astra" | "gpt-6.2-sol" {
  if (value !== "gpt-6.2-astra" && value !== "gpt-6.2-sol") {
    throw new Error("Select exactly gpt-6.2-astra or gpt-6.2-sol");
  }
  return value;
}

export function licenseCore(text: string): string {
  const normalized = text.replace(/\r\n/g, "\n");
  const scope = normalized.indexOf("\n\nScope:");
  return (scope === -1 ? normalized : normalized.slice(0, scope)).trimEnd();
}

/** Reject symlinks in every existing path component, including the leaf. */
export async function assertNoSymlinkAncestors(path: string): Promise<void> {
  const absolute = resolve(path);
  const root = parse(absolute).root;
  let current = root;
  for (const part of absolute.slice(root.length).split(sep).filter(Boolean)) {
    current = join(current, part);
    let entry: Awaited<ReturnType<typeof lstat>>;
    try {
      entry = await lstat(current);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
      throw error;
    }
    if (entry.isSymbolicLink()) throw new Error(`Refusing a symlinked path component: ${current}`);
  }
}

export async function hashFile(path: string): Promise<string> {
  return createHash("sha256")
    .update(await readFile(path))
    .digest("hex");
}

export async function verifyLicenseNotices(sourceRoot: string): Promise<void> {
  const upstreamPath = join(sourceRoot, "prompts/models/LICENSE");
  const adapterPath = join(sourceRoot, "gjc/LICENSE");
  await assertNoSymlinkAncestors(upstreamPath);
  await assertNoSymlinkAncestors(adapterPath);
  const upstream = await readFile(upstreamPath, "utf8");
  const adapter = await readFile(adapterPath, "utf8");
  const upstreamCore = licenseCore(upstream);
  if (!upstreamCore.startsWith("MIT License")) {
    throw new Error("Pinned upstream license is not the expected MIT notice");
  }
  if (licenseCore(adapter) !== upstreamCore) {
    throw new Error("Adapter license does not carry the pinned upstream notice");
  }
}

export async function buildStandaloneArtifacts({
  sourceRoot,
  outdir,
}: {
  sourceRoot: string;
  outdir: string;
}): Promise<void> {
  await mkdir(join(outdir, "adapter"), { recursive: true });
  const jobs = [
    { entry: "gjc/index.ts", directory: join(outdir, "adapter"), naming: "index.js" },
    { entry: "gjc/host-check.ts", directory: outdir, naming: "standalone.js" },
    { entry: "gjc/install.ts", directory: outdir, naming: "manage.js" },
  ];
  for (const job of jobs) {
    const result = await Bun.build({
      entrypoints: [join(sourceRoot, job.entry)],
      outdir: job.directory,
      target: "bun",
      format: "esm",
      naming: job.naming,
    });
    if (!result.success) {
      const detail = result.logs
        .map(log => log.message)
        .filter(Boolean)
        .join("; ");
      throw new Error(`Failed to build ${job.entry}${detail ? `: ${detail}` : ""}`);
    }
  }
}

async function runGit(root: string, args: string[]): Promise<{ exit: number; stdout: string }> {
  const child = Bun.spawn(["git", "-C", root, ...args], { stdout: "pipe", stderr: "pipe" });
  const [stdout, stderr, exit] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  void stderr;
  return { exit, stdout };
}

const defaultGit: SourceGit = {
  async head(root) {
    const result = await runGit(root, ["rev-parse", "HEAD"]);
    const revision = result.stdout.trim();
    if (result.exit !== 0 || !REVISION.test(revision)) throw new Error("Cannot read the source git HEAD");
    return revision;
  },
  async isAncestor(root, revision) {
    const result = await runGit(root, ["merge-base", "--is-ancestor", revision, "HEAD"]);
    if (result.exit === 0) return true;
    if (result.exit === 1) return false;
    throw new Error("Cannot verify pinned upstream ancestry");
  },
  async dirty(root, paths) {
    const result = await runGit(root, ["status", "--porcelain=v1", "--untracked-files=all", "--", ...paths]);
    if (result.exit !== 0) throw new Error("Cannot inspect the source worktree state");
    return result.stdout.trim().length > 0;
  },
};

async function installedGjcVersion(): Promise<string> {
  const child = (() => {
    try {
      return Bun.spawn(["gjc", "--version"], { stdout: "pipe", stderr: "pipe" });
    } catch {
      throw new Error("Cannot verify the installed GJC version");
    }
  })();
  const [stdout, stderr, exit] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  if (exit !== 0 || stderr.trim()) throw new Error("Cannot verify the installed GJC version");
  return stdout;
}

async function verifyGjcVersion(deps: InstallerDependencies): Promise<string> {
  const probe = await (deps.version ?? installedGjcVersion)();
  const stdout = typeof probe === "string" ? probe : probe.stdout;
  const stderr = typeof probe === "string" ? "" : (probe.stderr ?? "");
  const exit = typeof probe === "string" ? 0 : (probe.exit ?? 0);
  // Never echo raw diagnostics: they may contain paths or inherited configuration.
  if (exit !== 0 || stderr.trim()) throw new Error("Cannot verify the installed GJC version");
  const version = parseGjcVersion(stdout);
  if (version !== REQUIRED_GJC_VERSION) {
    throw new Error(`Requires installed GJC ${REQUIRED_GJC_VERSION}; found ${version}`);
  }
  return version;
}

function absoluteRoot(value: string | undefined, fallback: string): string {
  const selected = value ?? fallback;
  if (!isAbsolute(selected)) throw new Error("Install root must be absolute");
  return resolve(selected);
}

function inferInstalledRoot(deps: InstallerDependencies): string {
  const script = resolve(deps.scriptPath ?? import.meta.path);
  if (basename(script) !== "manage.js") {
    throw new Error("--root is required when running from the source checkout");
  }
  return dirname(script);
}

async function hashSources(sourceRoot: string): Promise<Record<string, string>> {
  const sources: Record<string, string> = {};
  for (const input of SOURCE_INPUTS) {
    const path = join(sourceRoot, input);
    await assertNoSymlinkAncestors(path);
    sources[input] = await hashFile(path);
  }
  return sources;
}

/** Rebind the manifest to the source actually present before publishing. */
async function assertSourceStable(
  sourceRoot: string,
  revision: string,
  dirty: boolean,
  sourceHashes: Record<string, string>,
  deps: InstallerDependencies,
): Promise<void> {
  const git = deps.git ?? defaultGit;
  if ((await git.head(sourceRoot)) !== revision) {
    throw new Error("Source HEAD changed while building; refusing to publish");
  }
  for (const input of SOURCE_INPUTS) {
    const path = join(sourceRoot, input);
    await assertNoSymlinkAncestors(path);
    if ((await hashFile(path)) !== sourceHashes[input]) {
      throw new Error("Runtime source changed while building; refusing to publish");
    }
  }
  if ((await git.dirty(sourceRoot, SOURCE_INPUTS)) !== dirty) {
    throw new Error("Runtime source state changed while building; refusing to publish");
  }
}

function sortedRecord<T>(value: Record<string, T>): Record<string, T> {
  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map(key => [key, value[key]!]),
  );
}

/** Stable fingerprint: excludes display-only createdAt but covers provenance and every hash. */
export function manifestFingerprint(manifest: InstallManifest): string {
  return JSON.stringify({
    schema: manifest.schema,
    installer: manifest.installer,
    purpose: manifest.purpose,
    root: manifest.root,
    revision: manifest.revision,
    prefixRevision: manifest.prefixRevision,
    dirty: manifest.dirty,
    allowDirty: manifest.allowDirty,
    versions: manifest.versions,
    sources: sortedRecord(manifest.sources),
    artifacts: sortedRecord(manifest.artifacts),
  });
}

export type InstallationInspection =
  | { state: "absent"; root: string }
  | { state: "installed"; root: string; manifest: InstallManifest }
  | { state: "invalid"; root: string; reason: string };

function hasExactKeys(value: unknown, expected: readonly string[]): boolean {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.keys(value).length === expected.length &&
    expected.every(key => Object.hasOwn(value, key))
  );
}

function canonicalTimestamp(value: unknown): boolean {
  if (typeof value !== "string" || value.length > 27) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString() === value;
}

/** Verify ownership, exact tree shape, and every owned artifact hash without mutating anything. */
export async function inspectInstallation(root: string, expectedRoot = resolve(root)): Promise<InstallationInspection> {
  const rootPath = resolve(root);
  const manifestRoot = resolve(expectedRoot);
  let rootEntry: Awaited<ReturnType<typeof lstat>>;
  try {
    rootEntry = await lstat(rootPath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { state: "absent", root: rootPath };
    throw error;
  }
  if (rootEntry.isSymbolicLink() || !rootEntry.isDirectory()) {
    return { state: "invalid", root: rootPath, reason: "install root is not a regular directory" };
  }

  const manifestPath = join(rootPath, MANIFEST_NAME);
  const manifestEntry = await lstat(manifestPath).catch(error => {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  });
  if (!manifestEntry) {
    return { state: "invalid", root: rootPath, reason: "install manifest is missing" };
  }
  if (manifestEntry.isSymbolicLink() || !manifestEntry.isFile()) {
    return { state: "invalid", root: rootPath, reason: "install manifest is not a regular file" };
  }
  let raw: string;
  try {
    raw = await readFile(manifestPath, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return { state: "invalid", root: rootPath, reason: "install manifest is missing" };
    }
    throw error;
  }
  let manifest: InstallManifest;
  try {
    manifest = JSON.parse(raw) as InstallManifest;
  } catch {
    return { state: "invalid", root: rootPath, reason: "install manifest is not valid JSON" };
  }
  if (
    !hasExactKeys(manifest, [
      "schema",
      "installer",
      "purpose",
      "root",
      "revision",
      "prefixRevision",
      "dirty",
      "allowDirty",
      "createdAt",
      "versions",
      "sources",
      "artifacts",
    ]) ||
    manifest.schema !== INSTALL_SCHEMA ||
    manifest.installer !== INSTALLER_ID ||
    manifest.purpose !== INSTALL_PURPOSE ||
    manifest.root !== manifestRoot
  ) {
    return { state: "invalid", root: rootPath, reason: "install manifest is not owned by this installer" };
  }
  if (
    typeof manifest.revision !== "string" ||
    !REVISION.test(manifest.revision) ||
    manifest.prefixRevision !== PINNED_UPSTREAM_REVISION ||
    typeof manifest.dirty !== "boolean" ||
    typeof manifest.allowDirty !== "boolean" ||
    (manifest.dirty && !manifest.allowDirty) ||
    !canonicalTimestamp(manifest.createdAt) ||
    !hasExactKeys(manifest.versions, ["bun", "gjc"]) ||
    manifest.versions.gjc !== REQUIRED_GJC_VERSION ||
    typeof manifest.versions.bun !== "string" ||
    !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(manifest.versions.bun)
  ) {
    return { state: "invalid", root: rootPath, reason: "install manifest provenance is invalid" };
  }

  const expectedTop = new Set(["adapter", "LICENSE", MANIFEST_NAME, "manage.js", "standalone.js"]);
  const entries = await readdir(rootPath);
  for (const name of entries) {
    if (!expectedTop.has(name)) {
      return { state: "invalid", root: rootPath, reason: "unexpected installed entry" };
    }
  }
  for (const name of expectedTop) {
    if (!entries.includes(name)) {
      return { state: "invalid", root: rootPath, reason: "missing installed entry" };
    }
  }

  const adapterPath = join(rootPath, "adapter");
  const adapterEntry = await lstat(adapterPath);
  if (adapterEntry.isSymbolicLink() || !adapterEntry.isDirectory()) {
    return { state: "invalid", root: rootPath, reason: "installed adapter is not a regular directory" };
  }
  const adapterEntries = await readdir(adapterPath);
  if (adapterEntries.length !== 1 || adapterEntries[0] !== "index.js") {
    return { state: "invalid", root: rootPath, reason: "unexpected installed adapter entries" };
  }

  if (
    !hasExactKeys(manifest.sources, SOURCE_INPUTS) ||
    !SOURCE_INPUTS.every(input => typeof manifest.sources[input] === "string" && HEX64.test(manifest.sources[input]!))
  ) {
    return { state: "invalid", root: rootPath, reason: "manifest source records are incomplete" };
  }

  if (
    !hasExactKeys(
      manifest.artifacts,
      ARTIFACT_SPECS.map(spec => spec.path),
    )
  ) {
    return { state: "invalid", root: rootPath, reason: "manifest artifact set is not exactly the owned set" };
  }

  for (const spec of ARTIFACT_SPECS) {
    const record = manifest.artifacts[spec.path];
    if (
      !hasExactKeys(record, ["path", "sha256", "bytes", "source"]) ||
      record.path !== spec.path ||
      typeof record.sha256 !== "string" ||
      !HEX64.test(record.sha256) ||
      !Number.isSafeInteger(record.bytes) ||
      record.bytes < 0 ||
      !hasExactKeys(record.source, ["path", "sha256"]) ||
      record.source.path !== spec.source ||
      typeof record.source.sha256 !== "string" ||
      !HEX64.test(record.source.sha256) ||
      manifest.sources[spec.source] !== record.source.sha256
    ) {
      return { state: "invalid", root: rootPath, reason: `manifest artifact record is invalid for ${spec.path}` };
    }
    const artifactPath = join(rootPath, spec.path);
    const artifactEntry = await lstat(artifactPath);
    if (artifactEntry.isSymbolicLink() || !artifactEntry.isFile()) {
      return { state: "invalid", root: rootPath, reason: `installed artifact is not a regular file: ${spec.path}` };
    }
    if (artifactEntry.size !== record.bytes) {
      return { state: "invalid", root: rootPath, reason: `installed artifact size mismatch: ${spec.path}` };
    }
    if ((await hashFile(artifactPath)) !== record.sha256) {
      return { state: "invalid", root: rootPath, reason: `installed artifact hash mismatch: ${spec.path}` };
    }
  }

  const finalManifestEntry = await lstat(manifestPath);
  if (finalManifestEntry.isSymbolicLink() || !finalManifestEntry.isFile()) {
    return { state: "invalid", root: rootPath, reason: "install manifest is not a regular file" };
  }
  return { state: "installed", root: rootPath, manifest };
}

async function inspectArtifact(
  path: string,
  artifactPath: string,
  source: { path: string; sha256: string },
): Promise<ArtifactRecord> {
  const entry = await lstat(path);
  if (entry.isSymbolicLink() || !entry.isFile()) {
    throw new Error(`Build did not produce a regular artifact: ${source.path}`);
  }
  return { path: artifactPath, sha256: await hashFile(path), bytes: entry.size, source };
}

async function prepareStaging(
  staging: string,
  sourceRoot: string,
  sourceHashes: Record<string, string>,
): Promise<InstallManifest> {
  const adapterDirectory = await lstat(join(staging, "adapter"));
  if (adapterDirectory.isSymbolicLink() || !adapterDirectory.isDirectory()) {
    throw new Error("Build did not produce a regular adapter directory");
  }
  await assertNoSymlinkAncestors(join(sourceRoot, "gjc/LICENSE"));
  await copyFile(join(sourceRoot, "gjc/LICENSE"), join(staging, "LICENSE"));
  const artifacts: Record<string, ArtifactRecord> = {};
  for (const spec of ARTIFACT_SPECS) {
    artifacts[spec.path] = await inspectArtifact(join(staging, spec.path), spec.path, {
      path: spec.source,
      sha256: sourceHashes[spec.source]!,
    });
  }
  return {
    schema: INSTALL_SCHEMA,
    installer: INSTALLER_ID,
    purpose: INSTALL_PURPOSE,
    root: resolve(staging),
    revision: "",
    prefixRevision: PINNED_UPSTREAM_REVISION,
    dirty: false,
    allowDirty: false,
    createdAt: "",
    versions: { bun: Bun.version, gjc: REQUIRED_GJC_VERSION },
    sources: sortedRecord(sourceHashes),
    artifacts: sortedRecord(artifacts),
  };
}

type PublicationExpectation =
  | { kind: "file"; sha256: string; bytes: number }
  | { kind: "adapter"; sha256: string; bytes: number };

async function publicationExpectations(
  staging: string,
  manifest: InstallManifest,
): Promise<Record<string, PublicationExpectation>> {
  const expectations: Record<string, PublicationExpectation> = {};
  for (const spec of ARTIFACT_SPECS) {
    const record = manifest.artifacts[spec.path]!;
    if (spec.path === "adapter/index.js") {
      expectations.adapter = { kind: "adapter", sha256: record.sha256, bytes: record.bytes };
    } else {
      expectations[spec.path] = { kind: "file", sha256: record.sha256, bytes: record.bytes };
    }
  }
  const manifestPath = join(staging, MANIFEST_NAME);
  const manifestEntry = await lstat(manifestPath);
  if (manifestEntry.isSymbolicLink() || !manifestEntry.isFile()) {
    throw new Error("Generated install manifest is not a regular file");
  }
  expectations[MANIFEST_NAME] = {
    kind: "file",
    sha256: await hashFile(manifestPath),
    bytes: manifestEntry.size,
  };
  return expectations;
}

async function removeIfUnchanged(path: string, expected: PublicationExpectation): Promise<void> {
  let entry: Awaited<ReturnType<typeof lstat>>;
  try {
    entry = await lstat(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
    throw error;
  }
  if (expected.kind === "file") {
    if (entry.isSymbolicLink() || !entry.isFile() || entry.size !== expected.bytes) return;
    if ((await hashFile(path)) !== expected.sha256) return;
    await rm(path);
    return;
  }
  if (entry.isSymbolicLink() || !entry.isDirectory()) return;
  const child = join(path, "index.js");
  let childEntry: Awaited<ReturnType<typeof lstat>>;
  try {
    childEntry = await lstat(child);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    await rmdir(path).catch(() => undefined);
    return;
  }
  if (childEntry.isSymbolicLink() || !childEntry.isFile() || childEntry.size !== expected.bytes) return;
  if ((await hashFile(child)) !== expected.sha256) return;
  await rm(child);
  await rmdir(path).catch(error => {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== "ENOTEMPTY" && code !== "EEXIST" && code !== "ENOENT") throw error;
  });
}

/** Remove only unchanged files this process published; leave unknown or edited content in place. */
async function rollbackPublication(
  root: string,
  moved: readonly string[],
  expectations: Record<string, PublicationExpectation>,
): Promise<boolean> {
  for (const name of moved) {
    const expected = expectations[name];
    if (!expected) continue;
    try {
      await removeIfUnchanged(join(root, name), expected);
    } catch {
      // Preserve anything that changed or cannot be proven ours.
    }
  }
  try {
    await rmdir(root);
    return true;
  } catch {
    return false;
  }
}

export interface InstallOptions {
  root?: string;
  revision: string;
  allowDirty?: boolean;
  dryRun?: boolean;
}

export interface InstallResult {
  state: "installed" | "unchanged" | "dry-run";
  root: string;
  revision: string;
  dirty: boolean;
  artifacts: string[];
}

export async function install(options: InstallOptions, deps: InstallerDependencies = {}): Promise<InstallResult> {
  const root = absoluteRoot(options.root, defaultInstallRoot());
  const sourceRoot = resolve(deps.sourceRoot ?? join(import.meta.dir, ".."));
  const revision = assertRevision(options.revision);
  await assertNoSymlinkAncestors(sourceRoot);
  await assertNoProfileOverlap(root);
  await assertNoSymlinkAncestors(root);
  const gjcVersion = await verifyGjcVersion(deps);
  const git = deps.git ?? defaultGit;
  const head = await git.head(sourceRoot);
  if (head !== revision) {
    throw new Error(`Source HEAD ${head} does not match --revision ${revision}`);
  }
  if (!(await git.isAncestor(sourceRoot, PINNED_UPSTREAM_REVISION))) {
    throw new Error(`Source HEAD is not descended from pinned upstream ${PINNED_UPSTREAM_REVISION}`);
  }
  const dirty = await git.dirty(sourceRoot, SOURCE_INPUTS);
  if (dirty && !options.allowDirty) {
    throw new Error("Refusing a dirty or untracked runtime source; pass --allow-dirty for explicit local testing");
  }
  await verifyLicenseNotices(sourceRoot);
  const sourceHashes = await hashSources(sourceRoot);

  const existing = await inspectInstallation(root);
  if (existing.state === "invalid") {
    throw new Error(`Refusing a foreign or modified destination: ${existing.reason}`);
  }

  const parent = dirname(root);
  const stagingParent = options.dryRun ? tmpdir() : parent;
  if (!options.dryRun) {
    await assertNoSymlinkAncestors(root);
    await mkdir(parent, { recursive: true });
  }
  const staging = await mkdtemp(join(stagingParent, `.${basename(root)}.install-`));
  try {
    await (deps.build ?? buildStandaloneArtifacts)({ sourceRoot, outdir: staging });
    await assertSourceStable(sourceRoot, revision, dirty, sourceHashes, deps);
    const manifest = await prepareStaging(staging, sourceRoot, sourceHashes);
    const artifactPaths = ARTIFACT_SPECS.map(spec => spec.path);
    manifest.root = root;
    manifest.revision = revision;
    manifest.prefixRevision = PINNED_UPSTREAM_REVISION;
    manifest.dirty = dirty;
    manifest.allowDirty = options.allowDirty === true;
    manifest.createdAt = (deps.now?.() ?? new Date()).toISOString();
    manifest.versions = { bun: Bun.version, gjc: gjcVersion };
    manifest.sources = sortedRecord(sourceHashes);
    manifest.artifacts = sortedRecord(manifest.artifacts);
    await writeFile(join(staging, MANIFEST_NAME), `${JSON.stringify(manifest, null, 2)}\n`);
    await assertSourceStable(sourceRoot, revision, dirty, sourceHashes, deps);

    const result = (state: InstallResult["state"]): InstallResult => ({
      state,
      root,
      revision,
      dirty,
      artifacts: artifactPaths,
    });

    if (existing.state === "installed") {
      if (manifestFingerprint(existing.manifest) !== manifestFingerprint(manifest)) {
        throw new Error("Refusing to overwrite an installation with different sources, artifacts, or build provenance");
      }
      return result(options.dryRun ? "dry-run" : "unchanged");
    }

    if (options.dryRun) return result("dry-run");

    const expectations = await publicationExpectations(staging, manifest);
    try {
      await mkdir(root);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      const raced = await inspectInstallation(root);
      if (raced.state === "installed" && manifestFingerprint(raced.manifest) === manifestFingerprint(manifest)) {
        return result("unchanged");
      }
      throw new Error("Refusing to overwrite a destination created during installation");
    }

    const moved: string[] = [];
    try {
      for (const entry of await readdir(staging)) {
        const source = join(staging, entry);
        const destination = join(root, entry);
        const sourceEntry = await lstat(source);
        if (sourceEntry.isSymbolicLink()) throw new Error("Build produced a symlinked artifact");
        if (entry === "adapter") {
          if (!sourceEntry.isDirectory()) throw new Error("Build produced an invalid adapter directory");
          await mkdir(destination);
          moved.push(entry);
          await copyFile(join(source, "index.js"), join(destination, "index.js"), constants.COPYFILE_EXCL);
        } else {
          if (!sourceEntry.isFile()) throw new Error("Build produced an invalid artifact entry");
          await copyFile(source, destination, constants.COPYFILE_EXCL);
          moved.push(entry);
        }
      }
      const published = await inspectInstallation(root);
      if (published.state !== "installed") {
        throw new Error(
          `Published installation failed verification: ${published.state === "invalid" ? published.reason : "absent"}`,
        );
      }
    } catch (error) {
      let preserved = true;
      try {
        preserved = !(await rollbackPublication(root, moved, expectations));
      } catch {
        preserved = true;
      }
      const message = error instanceof Error ? error.message : "Publication failed";
      throw new Error(preserved ? `${message}; preserved partial or foreign content` : message);
    }
    return result("installed");
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

export interface StatusOptions {
  root?: string;
  dryRun?: boolean;
}

export type StatusResult =
  | { state: "absent"; root: string }
  | { state: "installed"; root: string; manifest: InstallManifest }
  | { state: "invalid"; root: string; reason: string };

export async function status(options: StatusOptions, deps: InstallerDependencies = {}): Promise<StatusResult> {
  void deps;
  const root = absoluteRoot(options.root, defaultInstallRoot());
  await assertNoProfileOverlap(root);
  await assertNoSymlinkAncestors(root);
  const inspection = await inspectInstallation(root);
  return inspection;
}

export interface UninstallOptions {
  root?: string;
  dryRun?: boolean;
}

export interface UninstallResult {
  state: "absent" | "dry-run" | "removed";
  root: string;
  artifacts: string[];
}

export async function uninstall(options: UninstallOptions, deps: InstallerDependencies = {}): Promise<UninstallResult> {
  const root = absoluteRoot(options.root, defaultInstallRoot());
  await assertNoProfileOverlap(root);
  await assertNoSymlinkAncestors(root);
  const inspection = await inspectInstallation(root);
  const artifacts = ARTIFACT_SPECS.map(spec => spec.path);
  if (inspection.state === "absent") return { state: "absent", root, artifacts };
  if (inspection.state === "invalid") {
    throw new Error(`Refusing to remove a changed or foreign installation: ${inspection.reason}`);
  }
  if (options.dryRun) return { state: "dry-run", root, artifacts };

  const quarantine = join(dirname(root), `.${basename(root)}.uninstall-${randomUUID()}`);
  const move = deps.renamePath ?? rename;
  await move(root, quarantine);
  const quarantined = await inspectInstallation(quarantine, root);
  if (quarantined.state !== "installed") {
    try {
      await move(quarantine, root);
    } catch {
      throw new Error(
        "Uninstall refused: the installation changed during removal and was quarantined without deletion",
      );
    }
    throw new Error("Uninstall refused: the installation changed during removal and was restored without deletion");
  }
  try {
    await (deps.removeTree ?? ((path: string) => rm(path, { recursive: true, force: false })))(quarantine);
  } catch {
    try {
      await move(quarantine, root);
    } catch {
      throw new Error("Uninstall failed; the verified installation remains quarantined and could not be restored");
    }
    const afterFailure = await inspectInstallation(root, root).catch(() => undefined);
    if (afterFailure?.state === "installed") {
      throw new Error("Uninstall failed; the verified installation was preserved");
    }
    throw new Error("Uninstall failed; preserved remainder is incomplete or quarantined");
  }
  return { state: "removed", root, artifacts };
}

export interface RunOptions {
  root?: string;
  model: string;
  prompt?: string;
}

export interface RunResult {
  state: "completed";
  root: string;
  model: "gpt-6.2-astra" | "gpt-6.2-sol";
  exit: number;
}

async function spawnStandalone(
  command: string[],
  env: Record<string, string | undefined>,
  cwd: string,
): Promise<number> {
  const child = Bun.spawn(command, { cwd, env, stdin: "inherit", stdout: "inherit", stderr: "inherit" });
  return child.exited;
}

export async function run(options: RunOptions, deps: InstallerDependencies = {}): Promise<RunResult> {
  const root = options.root === undefined ? inferInstalledRoot(deps) : absoluteRoot(options.root, defaultInstallRoot());
  await assertNoProfileOverlap(root);
  await assertNoSymlinkAncestors(root);
  await verifyGjcVersion(deps);
  const inspection = await inspectInstallation(root);
  if (inspection.state === "absent") {
    throw new Error("Standalone installation is not installed at the selected root");
  }
  if (inspection.state === "invalid") {
    throw new Error(`Refusing to run a changed or foreign installation: ${inspection.reason}`);
  }
  const model = assertStandaloneModel(options.model);
  const env: Record<string, string | undefined> = {
    ...(deps.env ?? process.env),
    OMP_SUPERKIT_INSTALLED_ENTRY: join(root, "adapter", "index.js"),
  };
  const command = [
    deps.bunPath ?? process.execPath,
    join(root, "standalone.js"),
    "--codex",
    model,
    ...(options.prompt === undefined ? [] : [options.prompt]),
  ];
  const exit = await (deps.spawn ?? spawnStandalone)(command, env, process.cwd());
  if (exit !== 0) throw new Error(`Standalone harness exited with status ${exit}`);
  return { state: "completed", root, model, exit };
}

export type CliCommand = "install" | "status" | "uninstall" | "run" | "help";

export interface CliInvocation {
  command: CliCommand;
  options: {
    root?: string;
    revision?: string;
    allowDirty?: boolean;
    dryRun?: boolean;
    model?: string;
    prompt?: string;
  };
}

export const USAGE = `Usage:
  bun gjc/install.ts install --root <absolute destination> --revision <exact 40-char HEAD> [--allow-dirty] [--dry-run]
  bun gjc/install.ts status --root <absolute destination> [--dry-run]
  bun gjc/install.ts uninstall --root <absolute destination> [--dry-run]
  bun gjc/install.ts run --root <absolute destination> --model gpt-6.2-astra|gpt-6.2-sol [--prompt TEXT]
  bun <root>/manage.js run --model gpt-6.2-astra|gpt-6.2-sol [--prompt TEXT]

Root defaults to ~/.local/share/gjc-superkit-standalone.
The installed manage.js infers its own root; the source run command requires --root.`;

export function parseCli(argv: readonly string[]): CliInvocation {
  const [command, ...rest] = argv;
  if (!command || command === "--help" || command === "-h") return { command: "help", options: {} };
  if (!["install", "status", "uninstall", "run"].includes(command)) {
    throw new Error("Unknown command");
  }
  const options: CliInvocation["options"] = {};
  const seen = new Set<string>();
  for (let index = 0; index < rest.length; index++) {
    const token = rest[index]!;
    const take = (flag: string): string => {
      const value = rest[++index];
      if (value === undefined || value.startsWith("--")) throw new Error(`Missing value for ${flag}`);
      return value;
    };
    if (seen.has(token)) throw new Error("Duplicate option");
    seen.add(token);
    switch (token) {
      case "--root":
        options.root = take(token);
        break;
      case "--revision":
        options.revision = take(token);
        break;
      case "--allow-dirty":
        options.allowDirty = true;
        break;
      case "--dry-run":
        options.dryRun = true;
        break;
      case "--model":
        options.model = take(token);
        break;
      case "--prompt":
        options.prompt = take(token);
        break;
      case "--help":
      case "-h":
        return { command: "help", options: {} };
      default:
        throw new Error("Unknown option");
    }
  }
  const allowed: Record<Exclude<CliCommand, "help">, readonly string[]> = {
    install: ["--root", "--revision", "--allow-dirty", "--dry-run"],
    status: ["--root", "--dry-run"],
    uninstall: ["--root", "--dry-run"],
    run: ["--root", "--model", "--prompt"],
  };
  for (const flag of seen) {
    if (!allowed[command as Exclude<CliCommand, "help">].includes(flag) && !["--help", "-h"].includes(flag)) {
      throw new Error(`Option is not valid for ${command}`);
    }
  }
  return { command: command as Exclude<CliCommand, "help">, options };
}

async function main(argv: readonly string[]): Promise<void> {
  const invocation = parseCli(argv);
  if (invocation.command === "help") {
    console.log(USAGE);
    return;
  }
  const { options } = invocation;
  if (invocation.command === "install") {
    const result = await install({
      root: options.root,
      revision: options.revision ?? "",
      allowDirty: options.allowDirty,
      dryRun: options.dryRun,
    });
    console.log(JSON.stringify({ ok: true, ...result }, null, 2));
    return;
  }
  if (invocation.command === "status") {
    const result = await status({ root: options.root, dryRun: options.dryRun });
    console.log(JSON.stringify({ ok: result.state !== "invalid", ...result }, null, 2));
    if (result.state === "invalid") process.exitCode = 1;
    return;
  }
  if (invocation.command === "uninstall") {
    const result = await uninstall({ root: options.root, dryRun: options.dryRun });
    console.log(JSON.stringify({ ok: true, ...result }, null, 2));
    return;
  }
  const result = await run({ root: options.root, model: options.model ?? "", prompt: options.prompt });
  console.log(JSON.stringify({ ok: true, ...result }, null, 2));
}

if (import.meta.main) {
  main(process.argv.slice(2)).catch(error => {
    // Only installer-authored text: never echo credentials, environment selectors, or configs.
    const message = error instanceof Error ? error.message : "Unknown installer failure";
    console.error(JSON.stringify({ ok: false, error: message }));
    process.exitCode = 1;
  });
}
