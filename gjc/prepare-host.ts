// Fetch and verify the pinned public GJC release asset for the local host
// fixture. This does not install, replace, or launch the user's GJC; it only
// prepares the checkout's ignored .gjc-native-fixture directory.
import { strict as assert } from "node:assert";
import { randomUUID } from "node:crypto";
import { chmod, link, lstat, open, rm } from "node:fs/promises";
import { join } from "node:path";
import {
  assertFixturePlatform,
  ensureFixtureRoot,
  fixtureBinaryPath,
  fixtureRoot,
  HOST_BINARY_SHA256,
  HOST_BINARY_SIZE,
  HOST_BINARY_URL,
  relativeFixturePath,
  sha256File,
  verifyFixtureBinary,
} from "./host-fixture.ts";

const DOWNLOAD_TIMEOUT_MS = 10 * 60_000;
let stage = "platform-admission";

async function existingBinaryIsExact(): Promise<boolean> {
  let info;
  try {
    info = await lstat(fixtureBinaryPath());
  } catch (error) {
    if ((error as { code?: unknown }).code === "ENOENT") return false;
    throw error;
  }
  return info.isFile() && !info.isSymbolicLink() && info.size === HOST_BINARY_SIZE;
}

async function cleanTemporaryFile(path: string, primary?: unknown): Promise<void> {
  try {
    await rm(path, { force: true });
  } catch (cleanupError) {
    if (primary !== undefined) {
      throw new AggregateError([primary, cleanupError], "Fixture download and cleanup both failed.");
    }
    throw cleanupError;
  }
}

async function downloadToTemporaryFile(): Promise<string> {
  const temporaryPath = join(fixtureRoot(), `.${randomUUID()}.gjc-download`);
  let handle: Awaited<ReturnType<typeof open>> | undefined;
  try {
    const response = await fetch(HOST_BINARY_URL, {
      redirect: "follow",
      signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
    });
    assert(response.ok, `Public release asset request failed with HTTP ${response.status}.`);
    assert(response.body, "Public release asset response had no body.");
    const contentLength = response.headers.get("content-length");
    if (contentLength !== null) {
      assert.equal(Number(contentLength), HOST_BINARY_SIZE, "Release asset Content-Length does not match the fixed size.");
    }

    handle = await open(temporaryPath, "wx", 0o600);
    let bytes = 0;
    const reader = response.body.getReader();
    for (;;) {
      const result = await reader.read();
      if (result.done) break;
      const chunk = result.value;
      bytes += chunk.byteLength;
      assert(bytes <= HOST_BINARY_SIZE, "Release asset exceeded the fixed fixture size.");
      await handle.writeFile(chunk);
    }
    await handle.sync();
    await handle.close();
    handle = undefined;
    assert.equal(bytes, HOST_BINARY_SIZE, "Downloaded release asset byte count does not match the fixed size.");
    const sha256 = await sha256File(temporaryPath);
    assert.equal(sha256, HOST_BINARY_SHA256, "Downloaded release asset SHA-256 does not match the pinned value.");
    await chmod(temporaryPath, 0o755);
    return temporaryPath;
  } catch (error) {
    let primary = error;
    if (handle) {
      try {
        await handle.close();
      } catch (closeError) {
        primary = new AggregateError([primary, closeError], "Fixture download and close failed.");
      }
    }
    await cleanTemporaryFile(temporaryPath, primary);
    throw primary;
  }
}

async function publishExclusively(temporaryPath: string): Promise<void> {
  const finalPath = fixtureBinaryPath();
  try {
    // Hard-linking inside the same fixture directory is an exclusive publish:
    // an existing file is never replaced, even under a concurrent prepare run.
    await link(temporaryPath, finalPath);
  } catch (error) {
    if ((error as { code?: unknown }).code !== "EEXIST") throw error;
    const sha256 = await sha256File(finalPath);
    assert.equal(sha256, HOST_BINARY_SHA256, "Refusing an unexpected pre-existing fixture binary with a different digest.");
    assert.equal(
      (await lstat(finalPath)).size,
      HOST_BINARY_SIZE,
      "Refusing an unexpected pre-existing fixture binary with a different size.",
    );
  }
}

async function main(): Promise<void> {
  assertFixturePlatform();
  stage = "fixture-directory-admission";
  await ensureFixtureRoot({ create: true });
  const finalPath = fixtureBinaryPath();

  if (await existingBinaryIsExact()) {
    stage = "cached-binary-integrity-and-version";
    const verified = await verifyFixtureBinary();
    console.log(
      JSON.stringify({
        prepared: false,
        verified: true,
        path: relativeFixturePath(verified.path),
        sha256: verified.sha256,
        bytes: verified.size,
        version: verified.version,
      }),
    );
    return;
  }

  stage = "existing-binary-admission";
  const existing = await lstat(finalPath).catch(error => {
    if ((error as { code?: unknown }).code === "ENOENT") return undefined;
    throw error;
  });
  if (existing) {
    assert(
      existing.isFile() && !existing.isSymbolicLink(),
      "Refusing an unexpected existing fixture binary that is not a regular file.",
    );
    assert.fail("Refusing a pre-existing fixture binary whose size does not match the pinned release asset.");
  }

  let temporaryPath: string | undefined;
  let primary: unknown;
  try {
    stage = "download-and-integrity";
    temporaryPath = await downloadToTemporaryFile();
    stage = "exclusive-publication";
    await publishExclusively(temporaryPath);
  } catch (error) {
    primary = error;
    throw error;
  } finally {
    if (temporaryPath) {
      try {
        await cleanTemporaryFile(temporaryPath, primary);
      } catch (cleanupError) {
        if (primary === undefined) throw cleanupError;
        throw new AggregateError([primary, cleanupError], "Fixture preparation and cleanup both failed.");
      }
    }
  }
  stage = "published-binary-integrity-and-version";
  const verified = await verifyFixtureBinary();
  console.log(
    JSON.stringify({
      prepared: true,
      verified: true,
      path: relativeFixturePath(verified.path),
      sha256: verified.sha256,
      bytes: verified.size,
      version: verified.version,
    }),
  );
}

if (import.meta.main) {
  main().catch(() => {
    console.error(JSON.stringify({ prepared: false, verified: false, stage, error: "Fixture preparation failed." }));
    process.exitCode = 1;
  });
}
