import { strict as assert } from "node:assert";
import { appendFileSync, watch } from "node:fs";

export const startupStatus = "RELEASE-HOST-SESSION-STARTED";

interface ProbeApi {
  on(event: "session_start", handler: (event: unknown, ctx: {
    shutdown(): void;
    ui: { setStatus(key: string, text: string): void };
  }) => void): void;
}

// This fixture replaces HTTP only; OMP loads and runs the real package entry.
export default function installTransport(pi: ProbeApi): void {
  const trace = process.env.SUPERKIT_RELEASE_TEST_TRACE;
  const tag = process.env.SUPERKIT_RELEASE_TEST_TAG;
  assert(trace && tag, "release transport requires an isolated test scenario");
  globalThis.fetch = Object.assign(
    async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url !== "https://api.github.com/repos/snowykr/gjc-superkit/releases/latest") {
        throw new TypeError("HTTP outside the release fixture is disabled");
      }
      const request = new Request(input, init);
      appendFileSync(trace, `${request.method}\n`);
      assert.equal(request.method, "GET");
      assert(!request.headers.has("authorization") && !request.headers.has("cookie"), "the GitHub release request must be anonymous");
      return Response.json({ tag_name: tag, draft: false, prerelease: false });
    },
    { preconnect() { throw new TypeError("HTTP preconnections are disabled"); } },
  );

  // Use the footer, not notify(), so the readiness marker cannot overwrite the
  // package's notification or be mistaken for its rendered output.
  pi.on("session_start", (_event, ctx) => {
    const stop = watch(`${trace}.stop`, () => {
      stop.close();
      ctx.shutdown();
    });
    ctx.ui.setStatus("release-host-check", startupStatus);
  });
}
