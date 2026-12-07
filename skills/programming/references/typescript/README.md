
# TypeScript / JavaScript Programmer

Modern TypeScript. Type-strict, stack-first, async-correct.

## Philosophy

For model and signature decisions, follow [Boundaries and types](../implementation-decisions.md#boundaries-and-types). The rules below give its TypeScript implementation.

## Hard rules

These are deliberate project choices. Violations are always wrong, not "style preferences".

### Tooling

| Category | Use | Never |
|---|---|---|
| Runtime | Bun (native TS, single binary) | ts-node, tsx |
| Package manager | Bun (`bun install`) by default; `pnpm` when Node is required | npm, yarn (unless workspace requires it) |
| Linter + formatter | **oxlint + oxfmt**, with both local copy rules | New ESLint, Prettier, or Biome setups; retain them only in repositories already using them |
| Type checker | `tsc --noEmit` with strict config, or `tsgo --noEmit` if adopted by the project | skip type checking |
| Web framework | Hono | Express |
| Validation | Zod v4 (Standard Schema) | joi, yup, class-validator |
| Testing | `bun test` or vitest | jest |
| ORM | Drizzle | TypeORM, Prisma (unless already in project) |

### The iron list

1. **Readonly by default** — all `type`/`interface` properties are `readonly`. Arrays are `readonly T[]`. Mutable only when mutation is the documented purpose.
2. **Branded types for distinct IDs** — `type UserId = Brand<string, "UserId">`. Never pass raw `string` where a branded type exists.
3. **Exhaustive switch** — every `switch` on a discriminated union ends with `default: assertNever(x)`. No fall-through.
4. **No any** — `any` is banned in annotations, returns, and parameters. Use `unknown` and narrow.
5. **No type assertions** — `as any`, `as unknown` banned. `as const` and `satisfies` are fine.
6. **No non-null assertion** — `x!` is banned. Use narrowing or optional chaining (`x?.y`).
7. **No @ts-ignore / @ts-expect-error** — fix the type.
8. **No enum** — use `as const` objects + literal union types.
9. **Zod at boundaries** — external input (API, user, file) → Zod schema. Internal → plain types.
10. **Typed errors** — Error subclasses with typed fields. No `throw new Error("bare string")` for domain errors. Use Result for expected failures within 1-2 call levels; throw for propagation across many layers.
11. **as const for constants** — module-level constant objects and arrays use `as const`.
12. **import type** — type-only imports use `import type`. Enforced by `verbatimModuleSyntax`.
13. **Named exports only** — no `export default`. Exception: framework requirement (Next.js pages, etc.).
14. **No empty catch, no catch-and-swallow** — every `catch` block must either (a) narrow the error with `instanceof` and handle each case, or (b) re-throw. Empty catch blocks and `catch (e) { console.error(e) }` without narrowing or re-throw are banned — they hide bugs. At top-level boundaries (CLI entry, HTTP handler), opt out with `// no-excuse-ok: catch`.
15. **Scope resources and cancellation** — use `using` / `await using` for disposable resources. Pass cancellation and timeouts as `AbortSignal`.
16. **Parameters are never reassigned** — produce a new value.

### Data modeling — which construct, when

| Situation | Use |
|---|---|
| User input, API request/response | Zod schema + `z.infer` |
| Internal value object | `type` with `readonly` properties |
| Function with multiple outcomes | Discriminated union (`kind` field) |
| Contract for implementations | `interface` |
| Fixed constants | `as const` + literal union |
| Distinct primitive (UserId vs OrderId) | Branded type |
| Key-value map | `Record<K, V>` or index signature |

Strengthen a collection type only when its current shape admits a value that violates an actual caller invariant. Keep `readonly T[]` when callers handle empty input normally. If non-emptiness is guaranteed and a caller otherwise needs `!`, a cast, or an impossible-empty throw, construct or parse a `readonly [T, ...T[]]` at the owner of that invariant. Don't narrow a public input that legitimately accepts empty collections.

Load `data-modeling.md` for the full decision flowchart and comparison.

### When readonly does not apply

- **Framework state** (React `useState`, signals) — managed by framework.
- **Builder / accumulator** — object exists to be mutated (buffer, cache). Document why.
- **ORM mutations** — Drizzle insert/update objects.

### Why empty/unhandled catch is banned

In TypeScript, every `catch` receives `unknown`. The language gives you no type safety in catch blocks — you must earn it with `instanceof`. A bare `catch (e) { console.error(e) }` swallows `TypeError`, `RangeError`, and your domain errors identically. When a new error type appears, nothing warns you.

```typescript
// BANNED — empty catch
try { await fetchData() } catch {}
try { await fetchData() } catch (e) { /* will fix later */ }

// BANNED — catch-and-swallow (no narrowing, no rethrow)
try {
  const data = await api.get("/users")
} catch (e) {
  console.error("failed", e)
}

// GOOD — narrow with instanceof
try {
  const data = await api.get("/users")
} catch (e) {
  if (e instanceof HttpError) {
    logger.warn(`API ${e.status}: ${e.message}`)
    return fallback
  }
  throw e  // unknown errors propagate
}

// GOOD — top-level boundary (only place catch-all is acceptable)
async function main(): Promise<void> {  // no-excuse-ok: catch
  try {
    await run()
  } catch (e) {
    console.error("unhandled:", e)
    process.exit(1)
  }
}
```

### Libraries

| Domain | Library | Why |
|---|---|---|
| HTTP framework | Hono + `hono-openapi` | Lightweight, multi-runtime, middleware, OpenAPI |
| Validation | Zod v4 | Runtime validation + type inference |
| ORM | Drizzle | Type-safe SQL, no codegen |
| HTTP client | `ky` | Thin fetch wrapper (5KB); auto-throw on non-2xx, retry, timeout, hooks, prefixUrl. Browser + Node + Bun + Deno |
| HTTP client (perf) | `undici` (direct API) | When a Node backend needs connection pooling, HTTP/2, or pipelining |
| Testing | `bun test` / vitest | Fast, ESM-native |
| Logging | `pino` | Structured JSON, fast |
| CLI / TUI | `@clack/prompts` + `commander`; Ink for a full TUI | Interactive + parsing |
| LLM / agent | Vercel AI SDK | Typed tools, streaming, provider-neutral |
| Config from env | Zod schema over `process.env` | Parse once at startup |
| Data / analytics | Backend service | Keep heavy analytics out of the TS application |

> **HTTP client rule** - production code must not use bare `fetch()`. It has no retry, timeout, or error-handling policy and causes silent failures during incidents. Install **`ky`** by default, and use the **`undici`** direct API when a Node backend needs high-volume requests, connection pooling, HTTP/2, or pipelining. ~~`axios`~~ is forbidden after the supply-chain compromise (2026-03). `node-fetch` is unnecessary because Node 18+ includes built-in fetch.

## tsconfig — the one true config

Scaffold a new project with all strict defaults pre-configured:

```bash
bun run "$SKILL_DIR/scripts/typescript/new-project.ts" my-api
bun run "$SKILL_DIR/scripts/typescript/new-project.ts" my-api --path ./projects
```

Creates: `package.json` (Hono + Zod + oxlint + oxfmt + oxlint-tsgolint), strict `tsconfig.json`, `.oxlintrc.json`, `.oxfmtrc.json`, `lint/oxlint-plugin/` including its MIT license, `src/index.ts`, and `.gitignore`. Works on macOS, Linux, Windows.

**Use oxlint + oxfmt with `no-em-dash-copy` and `require-suppression-reason` by default for TS and JS.** Load [oxc-lint.md](oxc-lint.md) for the complete setup. Use `--type-aware` with its installed companion where supported; keep `tsc --noEmit` as the type gate. Rewrite paired em dashes as parenthetical or comma-delimited asides, not colon chains.

For the default Bun TypeScript stack, the CI gate is `bunx oxlint --type-aware --deny-warnings && bunx oxfmt --check && bunx tsc --noEmit && bun test`. Follow the existing runner when it differs, and use the [OXC reference](oxc-lint.md) for syntax-only JS or unsupported type-aware targets.

For manual setup: `bunx tsc --init`, then load `tsconfig-strict.md` for the full strict config.

Key flags beyond `"strict": true`:

| Flag | What it catches |
|---|---|
| `noUncheckedIndexedAccess` | `arr[0]` is `T \| undefined`, forces check |
| `exactOptionalPropertyTypes` | `{ x?: string }` ≠ `{ x: string \| undefined }` |
| `verbatimModuleSyntax` | Forces `import type` for type-only imports |
| `noFallthroughCasesInSwitch` | Forgotten `break` / `return` |
| `noPropertyAccessFromIndexSignature` | `.key` on index sig → bracket notation |

## Reference loading

Load on demand — not all at once.

| Need | Load |
|---|---|
| Strict tsconfig | [tsconfig-strict.md](tsconfig-strict.md) |
| Default oxlint + oxfmt configs, rule mappings, and local JS plugin | [oxc-lint.md](oxc-lint.md) |
| Type patterns (branded, as const, satisfies, narrowing, assertNever) | [type-patterns.md](type-patterns.md) |
| Data modeling (type vs interface vs Zod, readonly, parse-don't-validate) | [data-modeling.md](data-modeling.md) |
| Error handling (Result, typed errors, union vs throw) | [error-handling.md](error-handling.md) |
| Bootstrapping a new project (Bun, pnpm, Hono, Vite) | [bootstrap.md](bootstrap.md) |
| Hono backend stack (hono-openapi, Scalar, Swagger) | [backend-hono.md](backend-hono.md) |

## No-excuse audit

After editing TypeScript files, run `bun run "$SKILL_DIR/scripts/typescript/check-no-excuse-rules.ts" <changed TypeScript files>` from the project directory so it can resolve the project's `typescript`.

Use the script's diagnostics for rule IDs and [the OXC mapping](oxc-lint.md) for overlap with Oxlint. Reserve `// no-excuse-ok: any` for justified annotation exceptions and `// no-excuse-ok: catch` for top-level error boundaries; fix the type or handler elsewhere.

## In tests

Tests are strict too, with these exceptions (configure in `.oxlintrc.json` overrides):

| In tests you may | Why |
|---|---|
| Use `expect()` assertions | That's how testing works |
| Use magic numbers | Test data |
| Skip readonly on test fixtures | Mutable setup/teardown |

Tests still follow the iron list — branded types, typed errors, exhaustive switch — and the authoring gate in [`../testing/README.md`](../testing/README.md). Private members are reached through the public boundary, never by bracket notation: a test on internals is an implementation mirror that a behavior-preserving refactor breaks.

## Existing codebases

When editing an existing file that doesn't follow these rules: **write new code in strict style, don't refactor existing code in the same change.**

## Activation

This reference applies to `.ts`, `.tsx`, `.mts`, `.cts`, `.js`, `.jsx`, `.mjs`, and `.cjs`. JavaScript uses the same lint, formatting, and copy rules; TypeScript-only syntax and compiler gates apply to TS or checked JS projects. Even one-off scripts get the strict treatment.

Collection modeling guidance adapts pstack's TypeScript practices; see [pinned source and MIT notice](../../../superstack/ATTRIBUTION.md).
