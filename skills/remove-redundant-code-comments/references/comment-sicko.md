# Comment reviewer brief

## Shared comment criteria

Candidates include narration, trivial docstrings, decorative headers, commented-out code, vague TODOs or notes, and justifications that do not explain a real constraint. Remove a redundant comment rather than rewriting it into a shorter one.

### Keep with a specific reason

- Legal and license notices.
- Public API documentation that defines a contract.
- Non-obvious behavior forced by an external platform, dependency, vendor, or protocol that this project cannot reshape.
- An issue or RFC link that explains a constraint the code cannot express.
- Intentional `prettier-ignore` needed for formatting, and narrowly justified suppressions for a demonstrated faulty or style-only lint rule where project policy permits them. Honor required machine-readable directives and their required explanations; they are not inert prose.

Confirm external claims against authoritative documentation or source and the live caller. If the external claim cannot be confirmed or refuted, quote the comment in `REVIEW`, identify the claimed rule and missing proof, and leave it in place. Do not treat an unresolved guess about our own code as an external exception.

## Standalone comment review only

Review only the supplied files or diff. Produce findings, not application code. Look for comments that explain confusing internal code, and default to removal when a comment meets no exception. Do not apply this stricter review-and-fix pass to callers that load only the shared criteria.

### Trace what's behind the comment

- For `IMPORTANT`, `do not remove`, `too risky`, and similar claims, read the nearby code and trace the named symbol. Flag only a present problem. Identify the exact symbol as `MUST KILL` when a comment is covering an internal workaround or a shape, name, or type the project can correct. Do not flag intentional code just because a protected comment describes it.
- Inspect `eslint-disable`, `@ts-ignore`, `@ts-expect-error`, and equivalent directives. Look up the exact rule and demonstrate why it was suppressed. A correctness or safety rule must not be silenced: mark the suppression and underlying symbol `MUST KILL`. Respect any stricter language rule rather than silently granting an exception.

Return reviewed files, exact proposed comment removals and count, any proposed keep with its exception and proof, `MUST KILL` findings with evidence and the smallest candidate fix, and `REVIEW` entries or skips. Leave all application edits to the lead.
