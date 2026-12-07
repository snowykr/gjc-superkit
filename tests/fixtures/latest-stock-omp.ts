import { createHash } from "node:crypto";
import { chmodSync, mkdtempSync, rmSync } from "node:fs";
import { open } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const upstream = "can1357/oh-my-pi";
const METADATA_TIMEOUT_MS = 15_000;
const DOWNLOAD_TIMEOUT_MS = 180_000;
const VERSION_TIMEOUT_MS = 15_000;
const VERSION_PATH = "/usr/local/bin:/usr/bin:/bin";

export interface TransferOptions {
  /** Abort delivery even when the underlying body read never settles. */
  readonly signal?: AbortSignal;
  /** Exact expected byte count; defaults to a valid Content-Length header. */
  readonly expectedSize?: number;
}

function stage(message: string): void {
  console.log(`stock OMP: ${message}`);
}

async function download(url: string, signal: AbortSignal): Promise<Response> {
  const response = await fetch(url, { redirect: "follow", signal });
  if (!response.ok) throw new Error(`Unable to download ${url}: HTTP ${response.status}`);
  return response;
}

/**
 * Copy a response body into a new exclusive file instead of handing the
 * Response to Bun.write, which was observed to stall after the headers.
 * The caller owns the surrounding temporary directory.
 */
export async function writeResponseBody(
  response: Response,
  destination: string,
  options: TransferOptions = {},
): Promise<number> {
  const { signal } = options;
  signal?.throwIfAborted();
  if (!response.body) throw new Error("Stock OMP response had no body");
  const declared = response.headers.get("content-length");
  const expectedSize = options.expectedSize ?? (declared === null ? undefined : Number(declared));
  if (expectedSize !== undefined && (!Number.isSafeInteger(expectedSize) || expectedSize <= 0)) {
    throw new Error(`Stock OMP response declared an invalid size: ${String(expectedSize)}`);
  }

  const handle = await open(destination, "wx", 0o600);
  let bytes = 0;
  let failure: unknown;
  try {
    await response.body.pipeTo(new WritableStream<Uint8Array>({
      async write(chunk) {
        bytes += chunk.byteLength;
        if (expectedSize !== undefined && bytes > expectedSize) {
          throw new Error(`Stock OMP response exceeded its declared size of ${expectedSize} bytes`);
        }
        await handle.writeFile(chunk);
      },
    }), { signal });
    signal?.throwIfAborted();
    if (expectedSize !== undefined && bytes !== expectedSize) {
      throw new Error(`Stock OMP response ended after ${bytes} of ${expectedSize} bytes`);
    }
    if (bytes === 0) throw new Error("Stock OMP response body was empty");
    await handle.sync();
    return bytes;
  } catch (error) {
    failure = error;
    throw error;
  } finally {
    try {
      await handle.close();
    } catch (closeError) {
      if (failure === undefined) throw closeError;
      throw new AggregateError([failure, closeError], "Stock OMP transfer and file close both failed");
    }
  }
}

/** Accept exactly one published digest for the requested asset. */
export function parsePublishedChecksum(manifest: string, asset: string): string {
  const hashes = manifest.split(/\r?\n/).flatMap(line => {
    const match = /^([a-f\d]{64})[ \t]+\*?(\S+)$/i.exec(line.trim());
    return match?.[2] === asset ? [match[1].toLowerCase()] : [];
  });
  if (hashes.length !== 1) {
    throw new Error(`Expected exactly one published SHA-256 for ${asset}; found ${hashes.length}`);
  }
  return hashes[0];
}

export async function verifyFileChecksum(path: string, expected: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of Bun.file(path).stream()) hash.update(chunk);
  const actual = hash.digest("hex");
  if (actual !== expected) {
    throw new Error(`Stock OMP binary SHA-256 ${actual} does not match the published ${expected}`);
  }
  return actual;
}

/** Accept `omp/1.2.3`, `omp 1.2.3`, or `1.2.3`; refuse anything else. */
export function parseStockVersion(output: string): string {
  const line = output.trim();
  const version = line.replace(/^omp[ /]/i, "");
  if (!/^\d+\.\d+\.\d+$/.test(version)) {
    throw new Error(`Stock OMP returned an unexpected --version output: ${JSON.stringify(line)}`);
  }
  return version;
}

export async function readStockVersion(binary: string, timeoutMs = VERSION_TIMEOUT_MS): Promise<string> {
  const root = dirname(binary);
  const child = Bun.spawn([binary, "--version"], {
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
    timeout: timeoutMs,
    killSignal: "SIGTERM",
    // Probe with a temporary home so an installed profile is never consulted.
    env: { PATH: VERSION_PATH, HOME: root, TMPDIR: root, NO_COLOR: "1" },
  });
  const [stdout, stderr, exit] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  if (exit !== 0) throw new Error(`Stock OMP --version exited ${exit} (stderr bytes ${stderr.length})`);
  return parseStockVersion(stdout);
}

/** Fail closed unless the executable reports the resolved stable tag. */
export async function verifyStockVersion(binary: string, tag: string, timeoutMs = VERSION_TIMEOUT_MS): Promise<string> {
  if (!/^v\d+\.\d+\.\d+$/.test(tag)) {
    throw new Error(`Refusing to verify a stock OMP binary against a non-stable tag: ${JSON.stringify(tag)}`);
  }
  const expected = tag.slice(1);
  const actual = await readStockVersion(binary, timeoutMs);
  if (actual !== expected) throw new Error(`Stock OMP binary reported ${actual}, expected ${tag}`);
  return actual;
}

export async function withLatestStockOmp(run: (binary: string, version: string) => Promise<void>): Promise<void> {
  const { platform, arch } = process;
  if ((platform !== "darwin" && platform !== "linux") || (arch !== "arm64" && arch !== "x64")) {
    throw new Error(`No supported stock OMP test binary for ${platform}/${arch}`);
  }

  // Resolve the stable release each time; an installed or previously pinned binary cannot take precedence.
  stage("resolving the latest official stable release");
  const release: unknown = await (await download(
    `https://api.github.com/repos/${upstream}/releases/latest`,
    AbortSignal.timeout(METADATA_TIMEOUT_MS),
  )).json();
  if (typeof release !== "object" || release === null || !("tag_name" in release) ||
    typeof release.tag_name !== "string" || !/^v\d+\.\d+\.\d+$/.test(release.tag_name)) {
    throw new Error("The official latest OMP release did not advertise a stable version tag");
  }
  const tag = release.tag_name;
  const asset = `omp-${platform}-${arch}`;
  const base = `https://github.com/${upstream}/releases/download/${tag}`;
  stage(`latest official stable release is ${tag}`);
  const checksums = await (await download(`${base}/SHA256SUMS.txt`, AbortSignal.timeout(METADATA_TIMEOUT_MS))).text();
  const expected = parsePublishedChecksum(checksums, asset);

  const directory = mkdtempSync(join(tmpdir(), "omp-stock-host-"));
  const binary = join(directory, "omp");
  try {
    stage(`downloading ${asset}`);
    const signal = AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS);
    const response = await download(`${base}/${asset}`, signal);
    const bytes = await writeResponseBody(response, binary, { signal });
    await verifyFileChecksum(binary, expected);
    stage(`verified the published SHA-256 for ${asset} (${bytes} bytes)`);
    chmodSync(binary, 0o700);
    stage(`verifying ${asset} --version matches ${tag}`);
    await verifyStockVersion(binary, tag);
    console.log(`Using verified stock OMP ${tag}`);
    await run(binary, tag.slice(1));
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}
