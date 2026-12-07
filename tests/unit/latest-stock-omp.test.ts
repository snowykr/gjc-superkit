import { expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  parsePublishedChecksum,
  parseStockVersion,
  verifyFileChecksum,
  verifyStockVersion,
  writeResponseBody,
} from "../fixtures/latest-stock-omp";

// sha256("abc")
const ABC_SHA256 = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";

async function withRoot(run: (root: string) => Promise<void>): Promise<void> {
  const root = mkdtempSync(join(tmpdir(), "omp-stock-transfer-"));
  try {
    await run(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

function streamOf(chunks: readonly Uint8Array[]): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });
}

test("streamed chunks reach one new exclusive file byte-for-byte", async () => {
  await withRoot(async root => {
    const destination = join(root, "omp");
    const payload = new TextEncoder().encode("stock omp binary");
    const bytes = await writeResponseBody(new Response(streamOf([payload.slice(0, 5), payload.slice(5)])), destination);
    expect(bytes).toBe(payload.byteLength);
    expect(readFileSync(destination)).toEqual(Buffer.from(payload));
    // Windows does not implement POSIX group/other permission bits.
    if (process.platform !== "win32") expect(statSync(destination).mode & 0o077).toBe(0);

    await expect(writeResponseBody(new Response("replacement"), destination)).rejects.toThrow();
    expect(readFileSync(destination, "utf8")).toBe("stock omp binary");
  });
});

test("a body shorter than its declared length is refused instead of run", async () => {
  await withRoot(async root => {
    const destination = join(root, "omp");
    const response = new Response(new TextEncoder().encode("short"), { headers: { "content-length": "10" } });
    await expect(writeResponseBody(response, destination)).rejects.toThrow("ended after 5 of 10 bytes");
    await expect(writeResponseBody(new Response(null), join(root, "empty"))).rejects.toThrow("no body");
  });
});

test("a body longer than its declared length is refused", async () => {
  await withRoot(async root => {
    const destination = join(root, "omp");
    const response = new Response(new TextEncoder().encode("overlong"), { headers: { "content-length": "4" } });
    await expect(writeResponseBody(response, destination)).rejects.toThrow("exceeded its declared size of 4 bytes");
  });
});

test("a failed body read rejects and leaves no usable binary", async () => {
  await withRoot(async root => {
    const destination = join(root, "omp");
    let pulls = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (pulls++ === 0) controller.enqueue(new TextEncoder().encode("partial"));
        else controller.error(new Error("connection reset"));
      },
    });
    await expect(writeResponseBody(new Response(stream), destination)).rejects.toThrow("connection reset");
    expect(readFileSync(destination, "utf8")).toBe("partial");
  });
});

test("an aborted transfer rejects before writing and while a read is pending", async () => {
  await withRoot(async root => {
    const untouched = join(root, "before");
    await expect(writeResponseBody(new Response("payload"), untouched, {
      signal: AbortSignal.abort(new Error("cancelled before transfer")),
    })).rejects.toThrow("cancelled before transfer");
    expect(existsSync(untouched)).toBe(false);

    const pending = join(root, "during");
    const controller = new AbortController();
    const stalled = new ReadableStream<Uint8Array>({
      pull() {
        controller.abort(new Error("deadline during transfer"));
        return new Promise<void>(() => undefined);
      },
    });
    await expect(writeResponseBody(new Response(stalled), pending, { signal: controller.signal }))
      .rejects.toThrow("deadline during transfer");
  });
});

test("the published digest must be unique and match the downloaded bytes exactly", async () => {
  await withRoot(async root => {
    const manifest = [
      `${ABC_SHA256.toUpperCase()} *omp-linux-x64`,
      `${"0".repeat(64)}  omp-darwin-arm64`,
    ].join("\r\n");
    expect(parsePublishedChecksum(manifest, "omp-linux-x64")).toBe(ABC_SHA256);
    expect(() => parsePublishedChecksum(manifest, "omp-linux-arm64")).toThrow("found 0");
    expect(() => parsePublishedChecksum(`${manifest}\r\n${ABC_SHA256}  omp-linux-x64`, "omp-linux-x64"))
      .toThrow("found 2");

    const file = join(root, "payload");
    writeFileSync(file, "abc");
    expect(await verifyFileChecksum(file, ABC_SHA256)).toBe(ABC_SHA256);
    writeFileSync(file, "abd");
    await expect(verifyFileChecksum(file, ABC_SHA256)).rejects.toThrow("does not match the published");
  });
});

test("the version guard checks the actual executable against its resolved stable tag", async () => {
  expect(await verifyStockVersion(process.execPath, `v${Bun.version}`)).toBe(Bun.version);
  await expect(verifyStockVersion(process.execPath, "v0.0.0")).rejects.toThrow("expected v0.0.0");
  await expect(verifyStockVersion(process.execPath, Bun.version)).rejects.toThrow("non-stable tag");
  await withRoot(async root => {
    await expect(verifyStockVersion(join(root, "absent-binary"), "v19.4.7")).rejects.toThrow();
  });
  for (const output of ["omp/19.4.7", "omp 19.4.7", "19.4.7\n"]) {
    expect(parseStockVersion(output)).toBe("19.4.7");
  }
  for (const output of ["omp/19.4.7-rc.1", "omp/19.4.7\nforged", "v19.4.7", ""]) {
    expect(() => parseStockVersion(output)).toThrow("unexpected --version output");
  }
});
