import { expect, test } from "bun:test";
import { mkdtemp, readdir, rename, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { version } from "../../package.json";
import { checkForRelease } from "../../src/update-check";

const stable = { draft: false, prerelease: false };
const signal = new AbortController().signal;
// Keep the fixture newer when the package version is bumped.
const next = `${Number(version.split(".")[0]) + 1}.0.0`;

test("new GitHub releases produce a canonical link; cached startups do not repeat the request", async () => {
  const dir = await mkdtemp(join(tmpdir(), "gjc-superkit-releases-"));
  let requests = 0;
  const request = async (url: string, options: RequestInit) => {
    expect(url).toBe("https://api.github.com/repos/snowykr/gjc-superkit/releases/latest");
    expect(options.credentials).toBe("omit");
    expect(new Headers(options.headers).get("user-agent")).toBe("gjc-superkit-update-check");
    requests++;
    return Response.json({ ...stable, tag_name: `v${next}`, html_url: "https://example.invalid/" });
  };
  try {
    const [first, concurrent] = await Promise.all([
      checkForRelease(dir, signal, request), checkForRelease(dir, signal, request),
    ]);
    const notice = first ?? concurrent;
    expect(notice).toContain(`${version} → ${next}`);
    expect(notice).toContain(`https://github.com/snowykr/gjc-superkit/releases/tag/v${next}`);
    expect(notice).not.toContain("dbc-hbin/omp-superkit");
    expect(notice).not.toContain("example.invalid");
    expect(await checkForRelease(dir, signal, request)).toBe(notice);
    expect(requests).toBe(1);
    const [today] = await readdir(dir);
    await rename(join(dir, today), join(dir, "2000-01-01"));
    expect(await checkForRelease(dir, signal, request)).toBe(notice);
    expect(requests).toBe(2);
    expect(await readdir(dir)).toEqual([today]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("only a newer, stable release is announced; unavailable metadata stays quiet", async () => {
  const root = await mkdtemp(join(tmpdir(), "gjc-superkit-release-metadata-"));
  try {
    const responses = [
      Response.json({ ...stable, tag_name: `v${version}` }), Response.json({ ...stable, tag_name: "v0.0.0" }),
      Response.json({ ...stable, tag_name: `v${next}`, draft: true }),
      Response.json({ ...stable, tag_name: `v${next}`, prerelease: true }),
      Response.json({ ...stable, tag_name: `v${next}-rc.1` }),
      Response.json({ ...stable, tag_name: `v${next}\nforged notice` }), Response.json({}),
      new Response(null, { status: 404 }), new Response(null, { status: 429 }),
    ];
    for (const [i, response] of responses.entries()) {
      expect(await checkForRelease(join(root, String(i)), signal, async () => response)).toBeUndefined();
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
