// Linux/glibc filesystem primitives. No credential/config discovery or shell commands.
import { dlopen, FFIType, ptr } from "bun:ffi";
import { constants, fstatSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { chmod, lstat, mkdir, open, readFile, readdir, rmdir, unlink } from "node:fs/promises";
import { dirname, join, parse, resolve, sep } from "node:path";

export type TreeSeal = Record<string, { sha256: string; bytes: number }>;
export interface Operation {
  schema: "gjc-superkit.operation.v1";
  root: string;
  id: string;
  kind: "install" | "uninstall";
  entry: string;
  seal: TreeSeal;
}
export type Checkpoint = (phase: string) => Promise<void>;
const uid = () => {
  if (!process.geteuid) throw new Error("Linux account ownership cannot be verified");
  return process.geteuid();
};
const missing = (error: unknown) => (error as NodeJS.ErrnoException).code === "ENOENT";
const digest = (data: Uint8Array | string) => createHash("sha256").update(data).digest("hex");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const HASH = /^[0-9a-f]{64}$/;

function native() {
  try {
    return dlopen("libc.so.6", {
      flock: { args: [FFIType.i32, FFIType.i32], returns: FFIType.i32 },
      renameat2: { args: [FFIType.i32, FFIType.ptr, FFIType.i32, FFIType.ptr, FFIType.u32], returns: FFIType.i32 },
    });
  } catch {
    throw new Error("Linux/glibc flock and renameat2 support is required");
  }
}

export function operationPaths(root: string, id?: string) {
  const canonical = resolve(root);
  const prefix = join(dirname(canonical), `.gjc-superkit-${digest(canonical)}`);
  return {
    lock: `${prefix}.lock`, journal: `${prefix}.operation.json`,
    stage: id ? `${prefix}.stage-${id}` : `${prefix}.stage-`,
    quarantine: id ? `${prefix}.quarantine-${id}` : `${prefix}.quarantine-`,
  };
}

/** Sticky trusted ancestors (e.g. /tmp) protect owned child entries; non-sticky shared paths do not. */
export async function assertTrustedAncestors(path: string): Promise<void> {
  const absolute = resolve(path);
  let current = parse(absolute).root;
  for (const component of absolute.slice(current.length).split(sep).filter(Boolean)) {
    current = join(current, component);
    const stat = await lstat(current).catch(error => { if (missing(error)) return undefined; throw error; });
    if (!stat) continue;
    if (stat.isSymbolicLink()) throw new Error("Refusing a symlinked path component");
    if (!stat.isDirectory() || (stat.uid !== uid() && stat.uid !== 0)) {
      throw new Error("Refusing an untrusted installation ancestor");
    }
    if ((stat.mode & 0o022) !== 0 && (stat.mode & 0o1000) === 0) {
      throw new Error("Refusing a writable installation ancestor");
    }
  }
}

export async function assertPrivateDirectory(path: string): Promise<boolean> {
  const stat = await lstat(path).catch(error => { if (missing(error)) return undefined; throw error; });
  if (!stat) return false;
  if (!stat.isDirectory() || stat.isSymbolicLink() || stat.uid !== uid() || (stat.mode & 0o077) !== 0) {
    throw new Error("Installation directories must be private and owned by the current account");
  }
  return true;
}

export async function assertPrivateFile(path: string) {
  const stat = await lstat(path);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.uid !== uid() || (stat.mode & 0o077) !== 0 || stat.nlink !== 1) {
    throw new Error("Installation files must be private regular files owned by the current account");
  }
  return stat;
}

async function ensureParent(root: string): Promise<void> {
  const parent = dirname(root);
  const absent: string[] = [];
  let candidate = parent;
  while (!(await lstat(candidate).catch(error => { if (missing(error)) return undefined; throw error; }))) {
    absent.push(candidate); candidate = dirname(candidate);
  }
  await assertTrustedAncestors(candidate);
  for (const path of absent.reverse()) {
    try { await mkdir(path, { mode: 0o700 }); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error; }
    await assertTrustedAncestors(path);
  }
}

/** Inherited consumers retain this same open-file-description lock until their last close. */
export async function withDestinationLock<T>(root: string, mode: "install" | "mutate" | "read", action: (descriptor?: number) => Promise<T>): Promise<T> {
  await assertTrustedAncestors(dirname(root));
  if (mode === "install") await ensureParent(root);
  const parentExists = await lstat(dirname(root)).catch(error => { if (missing(error)) return undefined; throw error; });
  if (!parentExists) return action();
  await assertTrustedAncestors(dirname(root));
  const paths = operationPaths(root);
  let file;
  try {
    file = await open(paths.lock, constants.O_RDWR | constants.O_NOFOLLOW);
  } catch (error) {
    if (!missing(error)) throw new Error("Cannot open the destination coordination lock");
    if (mode === "read") return action();
    try {
      file = await open(paths.lock, constants.O_CREAT | constants.O_EXCL | constants.O_RDWR | constants.O_NOFOLLOW, 0o600);
      await file.chmod(0o600);
    } catch (race) {
      if ((race as NodeJS.ErrnoException).code !== "EEXIST") throw race;
      file = await open(paths.lock, constants.O_RDWR | constants.O_NOFOLLOW);
    }
  }
  const stat = await file.stat();
  if (!stat.isFile() || stat.uid !== uid() || (stat.mode & 0o077) !== 0 || stat.nlink !== 1 || stat.size !== 0) {
    await file.close(); throw new Error("Refusing a foreign destination coordination lock");
  }
  let libc: ReturnType<typeof native> | undefined;
  try {
    libc = native();
    if (libc.symbols.flock(file.fd, 2 | 4) !== 0) throw new Error("Destination busy or kernel lock unavailable");
    return await action(file.fd);
  } finally {
    await file.close(); libc?.close();
  }
}

/** Validate a borrowed descriptor without reopening, closing or explicitly unlocking it. */
export async function assertDestinationLock(root: string, descriptor: number): Promise<void> {
  try {
    if (!Number.isInteger(descriptor) || descriptor < 0 || descriptor > 0x7fffffff) throw new Error();
    await assertTrustedAncestors(dirname(root));
    if (!(await assertPrivateDirectory(root))) throw new Error();
    const path = await assertPrivateFile(operationPaths(root).lock);
    const file = fstatSync(descriptor);
    if (!file.isFile() || file.dev !== path.dev || file.ino !== path.ino || file.uid !== uid()
      || (file.mode & 0o077) !== 0 || file.nlink !== 1 || file.size !== 0 || path.size !== 0) throw new Error();
    const libc = native();
    try {
      if (libc.symbols.flock(descriptor, 2 | 4) !== 0) throw new Error();
    } finally { libc.close(); }
  } catch {
    throw new Error("Missing or mismatched destination lifetime lock");
  }
}

export async function syncDirectory(path: string) {
  const file = await open(path, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
  try { await file.sync(); } finally { await file.close(); }
}

/** Atomic same-filesystem move which cannot replace even an empty foreign directory. */
export async function atomicMove(from: string, to: string): Promise<void> {
  const source = Buffer.from(from + "\0");
  const destination = Buffer.from(to + "\0");
  const libc = native();
  try {
    if (libc.symbols.renameat2(-100, ptr(source), -100, ptr(destination), 1) !== 0) {
      throw new Error("Atomic move refused; destination may exist or filesystem is unsupported");
    }
  } finally { libc.close(); }
  await syncDirectory(dirname(to));
}

export async function createStage(root: string): Promise<string> {
  const path = operationPaths(root, randomUUID()).stage;
  await mkdir(path, { mode: 0o700 });
  await chmod(path, 0o700);
  return path;
}

async function treeEntries(path: string, files: readonly string[], allowMissing: boolean, freshStage = false): Promise<string[]> {
  if (!(await assertPrivateDirectory(path))) {
    if (allowMissing) return [];
    throw new Error("Transaction tree is missing");
  }
  const directories = new Set(files.map(file => dirname(file)).filter(dir => dir !== "."));
  const found: string[] = [];
  async function visit(directory: string, prefix: string) {
    for (const name of await readdir(directory)) {
      const key = prefix ? `${prefix}/${name}` : name;
      const child = join(directory, name); const stat = await lstat(child);
      if (stat.isSymbolicLink() || stat.uid !== uid()) throw new Error("Refusing redirected or foreign transaction content");
      if (directories.has(key) && stat.isDirectory()) {
        if (!freshStage) await assertPrivateDirectory(child);
        await visit(child, key);
      }
      else if (files.includes(key) && stat.isFile() && stat.nlink === 1) found.push(key);
      else throw new Error("Refusing unknown transaction content");
    }
  }
  await visit(path, "");
  if (!allowMissing && files.some(file => !found.includes(file))) throw new Error("Transaction tree is incomplete");
  return found;
}

/** Only fresh, exclusive staging trees may be hardened; never chmod existing user installations. */
export async function sealStage(path: string, files: readonly string[]): Promise<TreeSeal> {
  const found = await treeEntries(path, files, false, true);
  for (const dir of new Set(found.map(file => dirname(file)).filter(dir => dir !== "."))) await chmod(join(path, dir), 0o700);
  const seal: TreeSeal = {};
  for (const name of found.sort()) {
    const filePath = join(path, name); await chmod(filePath, 0o600);
    const file = await open(filePath, constants.O_RDONLY | constants.O_NOFOLLOW);
    try { await file.sync(); } finally { await file.close(); }
    const stat = await assertPrivateFile(filePath);
    seal[name] = { sha256: digest(await readFile(filePath)), bytes: stat.size };
  }
  for (const dir of new Set(found.map(file => dirname(file)).filter(dir => dir !== "."))) await syncDirectory(join(path, dir));
  await syncDirectory(path);
  return seal;
}

export async function snapshotOwnedTree(path: string, files: readonly string[]): Promise<TreeSeal> {
  const found = await treeEntries(path, files, false);
  const seal: TreeSeal = {};
  for (const name of found.sort()) {
    const filePath = join(path, name); const stat = await assertPrivateFile(filePath);
    seal[name] = { sha256: digest(await readFile(filePath)), bytes: stat.size };
  }
  return seal;
}

/** Only the creator calls this for its unpublished private stage; unknown entries are preserved. */
export async function discardStage(path: string, files: readonly string[]): Promise<void> {
  const found = await treeEntries(path, files, true, true);
  for (const name of found) await unlink(join(path, name));
  for (const dir of [...new Set(files.map(file => dirname(file)).filter(dir => dir !== "."))].sort().reverse()) {
    await rmdir(join(path, dir)).catch(error => { if (!missing(error)) throw error; });
  }
  await rmdir(path).catch(error => { if (!missing(error)) throw error; });
}

export async function verifySeal(path: string, seal: TreeSeal, partial = false): Promise<void> {
  const found = await treeEntries(path, Object.keys(seal), partial);
  for (const name of found) {
    const stat = await assertPrivateFile(join(path, name)); const expected = seal[name]!;
    if (stat.size !== expected.bytes || digest(await readFile(join(path, name))) !== expected.sha256) {
      throw new Error("Transaction content changed; preserving it without deletion");
    }
  }
}

export async function writeOperation(root: string, kind: Operation["kind"], entry: string, seal: TreeSeal): Promise<Operation> {
  // The final 36 characters are the UUID; paths are recomputed rather than trusted from input.
  const operationId = entry.slice(-36);
  const paths = operationPaths(root, operationId);
  if (!UUID.test(operationId) || entry !== (kind === "install" ? paths.stage : paths.quarantine)) throw new Error("Invalid transaction entry");
  const operation: Operation = { schema: "gjc-superkit.operation.v1", root: resolve(root), id: operationId, kind, entry, seal };
  const temporary = `${paths.journal}.tmp-${randomUUID()}`;
  const file = await open(temporary, constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY | constants.O_NOFOLLOW, 0o600);
  try { await file.chmod(0o600); await file.writeFile(JSON.stringify(operation)); await file.sync(); }
  finally { await file.close(); }
  await atomicMove(temporary, paths.journal);
  return operation;
}

export async function readOperation(root: string, files: readonly string[]): Promise<Operation | undefined> {
  const path = operationPaths(root).journal;
  const stat = await lstat(path).catch(error => { if (missing(error)) return undefined; throw error; });
  if (!stat) return undefined;
  await assertPrivateFile(path);
  if (stat.size > 32768) throw new Error("Invalid destination operation record");
  let value: Operation;
  try { value = JSON.parse(await readFile(path, "utf8")); }
  catch { throw new Error("Invalid destination operation record"); }
  const exact = (object: unknown, keys: readonly string[]) => typeof object === "object" && object !== null && !Array.isArray(object)
    && Object.keys(object).length === keys.length && keys.every(key => Object.hasOwn(object, key));
  if (!exact(value, ["schema", "root", "id", "kind", "entry", "seal"]) || value.schema !== "gjc-superkit.operation.v1"
    || value.root !== resolve(root) || typeof value.id !== "string" || !UUID.test(value.id)
    || typeof value.kind !== "string" || !["install", "uninstall"].includes(value.kind)
    || typeof value.entry !== "string"
    || value.entry !== (value.kind === "install" ? operationPaths(root, value.id).stage : operationPaths(root, value.id).quarantine)
    || !exact(value.seal, files)) throw new Error("Invalid root-bound destination operation record");
  for (const name of files) {
    const record = value.seal[name];
    if (!exact(record, ["sha256", "bytes"]) || typeof record?.sha256 !== "string" || !HASH.test(record.sha256)
      || !Number.isSafeInteger(record.bytes) || record.bytes < 0) throw new Error("Invalid operation content seal");
  }
  return value;
}

export async function clearOperation(root: string): Promise<void> {
  await unlink(operationPaths(root).journal);
  await syncDirectory(dirname(root));
}

/** A complete snapshot authorizes only unchanged remaining files; absence is allowed after SIGKILL. */
export async function removeSealedTree(path: string, seal: TreeSeal, checkpoint?: Checkpoint): Promise<void> {
  await verifySeal(path, seal, true);
  for (const name of Object.keys(seal).sort()) {
    const filePath = join(path, name);
    const stat = await lstat(filePath).catch(error => { if (missing(error)) return undefined; throw error; });
    if (!stat) continue;
    await verifySeal(path, seal, true);
    await unlink(filePath);
    await checkpoint?.("uninstall:removed-file");
  }
  for (const dir of [...new Set(Object.keys(seal).map(file => dirname(file)).filter(dir => dir !== "."))].sort().reverse()) {
    await rmdir(join(path, dir)).catch(error => { if (!missing(error)) throw error; });
  }
  await rmdir(path).catch(error => { if (!missing(error)) throw error; });
  await syncDirectory(dirname(path));
  await checkpoint?.("uninstall:removed-tree");
}

export async function recoverOperation(root: string, files: readonly string[], checkpoint?: Checkpoint, dryRun = false): Promise<Operation["kind"] | undefined> {
  const operation = await readOperation(root, files);
  if (!operation) return undefined;
  const rootExists = await lstat(root).catch(error => { if (missing(error)) return undefined; throw error; });
  const entryExists = await lstat(operation.entry).catch(error => { if (missing(error)) return undefined; throw error; });
  if (operation.kind === "install") {
    if (rootExists) {
      await verifySeal(root, operation.seal);
      if (entryExists) throw new Error("Ambiguous install transaction; preserving both trees");
    } else {
      await verifySeal(operation.entry, operation.seal);
      if (!dryRun) {
        await atomicMove(operation.entry, root);
        await checkpoint?.("install:published");
      }
    }
  } else {
    if (rootExists && entryExists) throw new Error("Ambiguous uninstall transaction; preserving both trees");
    if (rootExists) {
      await verifySeal(root, operation.seal);
      if (!dryRun) {
        await atomicMove(root, operation.entry);
        await checkpoint?.("uninstall:quarantined");
      }
    }
    if (!dryRun) await removeSealedTree(operation.entry, operation.seal, checkpoint);
    else if (entryExists) await verifySeal(operation.entry, operation.seal, true);
  }
  if (!dryRun) await clearOperation(root);
  return operation.kind;
}
