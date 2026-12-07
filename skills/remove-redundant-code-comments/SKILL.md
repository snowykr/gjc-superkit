---
name: remove-redundant-code-comments
description: "Review a scoped diff for removable comments and the code problems they explain; verify keeps and fix accepted root causes."
disable-model-invocation: true
---

# Remove redundant code comments

This is a comment-first review with a second pass on code that needs the comment to make sense. Use [refactor](skill://refactor) for broader behavior-preserving code cleanup.

1. **Fix the scope.** Use the caller's files or diff. Otherwise use the actual base (default to `main` when no other base is established) and review the current change against it, including relevant working-tree edits. Do not sweep unchanged files or undo someone else's edits.
2. **Get a fresh review.** Give an appropriate native review worker the full [comment reviewer brief](references/comment-sicko.md) and the scope. Request exact proposed removals and problem symbols, not application edits. Accept a comment-only patch from a worker only in a permitted owned scratch output. When delegation is unavailable, run the same review as a separate pass yourself.
3. **Audit the findings.** Read the affected lines, trace `IMPORTANT` or `do not remove` claims to their actual callers, and check in-scope lint and TypeScript suppressions even if the reviewer missed them. Reject scope escapes, application edits from the reviewer, incorrect `MUST KILL` flags, and removals covered by a proven exception. A comment needs a specific proven exception to survive, except for the constraint decisions in step 5 and unresolved external rules marked `REVIEW`; an ambiguous internal claim is not an exception. Internal surprises need a code fix, not a restored explanation.

   For a rejected report, discard the affected scratch changes and rerun once with the specific error named when that can settle it. If the rerun still fails, keep only substantiated findings and report the rest open.
4. **Apply accepted deletions and fix the code they exposed.** Remove dead paths or needless parameters, use the real API, or change the name or type that made intentional behavior obscure. If any findings require a new shape, run [Design code architecture](skill://design-code-architecture) once for the set and stop at the sketch before implementing. Apply the smallest authorized root fix and remove the named workarounds it replaces; do not widen scope or add symptom guards. If the root cause is outside the fence, make only the safe in-scope correction and report the remainder open. Keep a required constraint until its replacement is verified; don't leave a failing change or weaken a correctness rule to remove a suppression.
5. **Offer executable constraints.** For a genuine in-scope `do not remove`, `do not change wording`, or `consult the owner` rule, show the cheapest applicable enforcement at its owner: type, runtime check, test, or lint. Obtain the material decision before introducing that enforcement, with explicit prior authorization for an unattended run. If approved, prove the rule catches a real violation and still accepts a valid case, then delete the redundant comment. If not approved, leave genuine constraints intact and report them as unenforced; an unsupported warning can be removed on its own evidence.

Report the deletion count, restored or protected comments, unresolved `REVIEW` items, reruns, any design sketch, fixes and verification, offered or applied encodings, and other open work.
