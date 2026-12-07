# Network, response waits and QA evidence

Prefer passive traffic observation when a page already fetched the structured data the task needs.
A response is evidence of what arrived, not automatic proof that it is complete or authoritative.
Verify status, MIME, schema, pagination and requested scope. Do not replay a private endpoint,
mutate requests or export account data merely because its URL appeared in a log.
Use `help://eval/browser` for live filter syntax, timeouts, return shapes and backend limits.

## Passive request JSON

Filter `requests` to the relevant traffic; read the selected `request(id)` before eviction.
Inspect its content type and truncation, decoding a returned binary `{ base64 }` body only when
needed. Bounded history or a truncated body cannot prove completeness. Credential-header redaction
does not sanitize URLs, bodies, HARs or custom secret headers; redact before sharing.

Check the backend before choosing body evidence. WebKit cannot capture wire response bodies,
and Tern has partial traffic coverage. Authorized WebKit page-visible data read via `evaluate`
is not a wire response or a HAR body. Use a capable authorized connection for actual bodies;
do not automatically refetch a private endpoint or replace an authenticated criterion with an
unrelated owned browser.

## Subscribe before the triggering action

An event waiter and its action must share one `tab.run`; separate calls can leave the named tab
busy and block the trigger. Use response and navigation waiters inside the run, not as direct
outer helpers. Raise the containing Eval/run budget as needed; a long event timeout alone does not
expand it. Follow the live syntax; if a required `RegExp` cannot be passed directly, construct it
inside the run.

For a task-owned Chromium test form with `button[type=submit]` that sends `/api/echo`, this captures
the exact response and then separately verifies the rendered postcondition. The body-reading
recipe is not promised by the Puppeteer-like Tern/WebKit subset:

```js
const responseEvidence = await tab.run(async ({ tab }) => {
  const response = tab.waitForResponse(/\/api\/echo(?:\?|$)/, { timeout: 5000 });
  await tab.click("button[type=submit]");
  const received = await response;
  return { status: received.status(), url: received.url(), body: await received.json() };
});
console.log(responseEvidence);
```

Use selectors and response patterns established from the actual target, not these fixture values.
On real flows filter by the relevant method/request when several responses share a URL. Wait for the
specific success/error text, URL or selector afterward. A 200 response can still contain an error.
Navigation and download waits use the same order; validate the completed download before reading
its file. Direct text or selector waits can verify persistent postconditions after the action.

## Infinite scroll and pagination

Discover which API and scroll owner supply the next batch. Record request IDs/cursors, read the
new matching JSON, validate it and deduplicate by the data's real key. Scroll or click the actual
next control, with the expected response subscribed first, then reconcile its batch. Stop at the
user's requested count, an observed end/cursor condition, a repeated no-progress result, or the
run's declared collection allowance. State partial coverage explicitly when bounded history,
truncated bodies or access limitations prevent completeness.

OMP has no `collectWhileScrolling`, `popJson` or `summary` method. A short task-local loop using the
existing request and page helpers is sufficient; do not introduce a collector SDK or guess item
counts, endpoint shapes or stable IDs from unrelated sites.

## Controlled request interception

Interception changes behavior. Use it only for an authorized test or requested network policy,
not as proof of the unmodified flow. Install the narrow test route, verify the actual application
postcondition, then remove only that route in a finally path. Do not use blanket `unroute()` on
a borrowed tab or mistake all-resource passive capture for all-resource interception.
`allowed_domains` is not a sandbox or an authorization grant.

## Cursor-based console and error evidence

Record separate console/error cursors before navigation or the triggering action, without clearing
history. On a public tab, arm capture before navigation if the claim covers page load: no entries
exist for time before `captureStartedAt`. Keep the boundaries of what was recorded. After the
scenario and its semantic wait, read the later entries:

```js
// Before the authorized scenario, on its already-open handle:
const consoleBefore = await tab.console();
const errorsBefore = await tab.errors();

// After the scenario and its expected-state wait:
const consoleBatch = await tab.console({ since: consoleBefore.nextSeq });
const errorBatch = await tab.errors({ since: errorsBefore.nextSeq });
console.log({
  consoleEntries: consoleBatch.entries,
  errorEntries: errorBatch.entries,
  captureStartedAt: consoleBefore.captureStartedAt ?? errorsBefore.captureStartedAt,
  console: { from: consoleBefore.nextSeq, to: consoleBatch.nextSeq,
    droppedBefore: consoleBefore.dropped, droppedAfter: consoleBatch.dropped },
  errors: { from: errorsBefore.nextSeq, to: errorBatch.nextSeq,
    droppedBefore: errorsBefore.dropped, droppedAfter: errorBatch.dropped },
});
```

Continue from each stream's own `nextSeq` at subsequent checkpoints or when a limit splits a batch.
Keep cursors and overflow counts with the action log. `dropped` is cumulative since clear, not an
error count or per-scenario loss count. An empty batch does not prove clean coverage when entries
were dropped or the backend cannot capture the source. Do not clear shared diagnostic history:
`clear: true` and `clearConsole()` clear both streams. If the live host lacks these cursors,
record that gap rather than upgrading or adding a compatibility wrapper.

## HAR, Chromium traces and step records

These artifacts have different formats:

- Start HAR before the scenario with `harStart({ content: "none" })` when bodies are unnecessary;
  `none` does not remove all sensitive URLs/headers. Use `text` or `all` only for necessary,
  authorized content on a capable backend. Save via `harStop({ path: actualEvidencePath })` to a
  task-owned path. Confirm the expected retained entries and bodies, not just the file's existence.
- A Chromium performance trace (`traceStart({ screenshots: true })`, then
  `traceStop({ path: actualTracePath })`) is not OmOWright's `trace.jsonl` step log. Tracing is
  connection-level and can conflict with another trace on a shared browser.
- Console/errors, DOM/a11y and performance metrics answer different questions. Screenshots and
  the action log show before/after state. CPU profiles and video are optional, separate evidence.

For reconstructable QA, record the action/expected state, actual response or source result, relevant
console/error entries, before/after capture paths and tested runtime/backend. Stop each recording
that this task successfully started in a finally path; preserve a primary failure if cleanup also
fails. Do not add trace wrappers merely to reproduce upstream's package format. Inspect the actual
returned artifacts and redact secrets/private data before external sharing.

Missing wire or trace coverage stays an exact capability gap; server logs and semantic page state
can supply other evidence without being relabeled as that trace.

## Cookies and sessions

Native storage helpers do not authorize exporting or decrypting the user's live browser profile.
Use the authorized existing relay/CDP tab for authenticated criteria. Imports into a dedicated test
profile require an explicitly supplied/authorized state artifact; keep it private and do not claim
that device-bound or tab-bound sessions will transfer. Never clear real user cookies/storage to
recover a failed test, and never print tokens or secret response bodies in a general network report.
Native clipboard helpers likewise do not authorize reading unrelated secrets or replacing the
user's clipboard.
