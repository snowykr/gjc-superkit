# Reflection report contract

Use the [reflection workflow](../SKILL.md) for evidence and persistence decisions. The schema below describes the report, not native tool inputs or available operations.

## Reflection JSON receipt schema

```json
{
  "type": "object",
  "properties": {
    "summary": {"type": "string"},
    "coverage": {
      "type": "object",
      "properties": {
        "reviewed": {"type": "string"},
        "partial": {"type": "boolean"},
        "unreviewed": {"type": "string"}
      },
      "required": ["reviewed", "partial", "unreviewed"], "additionalProperties": false
    },
    "memoryChanges": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "operation": {"type": "string", "enum": ["retain", "update", "invalidate", "forget"]},
          "memoryId": {"type": ["string", "null"]},
          "reason": {"type": "string"},
          "receipt": {"type": "string"}
        },
        "required": ["operation", "memoryId", "reason", "receipt"], "additionalProperties": false
      }
    },
    "skillChanges": {
      "type": "object",
      "properties": {
        "operation": {"type": "string", "enum": ["update", "extend", "deprecate", "split", "create", "none"]},
        "targets": {"type": "array", "items": {"type": "string"}},
        "receipts": {"type": "array", "items": {"type": "string"}}
      },
      "required": ["operation", "targets", "receipts"], "additionalProperties": false
    },
    "skipped": {"type": "array", "items": {"type": "string"}},
    "issues": {"type": "array", "items": {"type": "string"}},
    "commit": {"type": "string", "enum": ["no commit"]}
  },
  "required": ["summary", "coverage", "memoryChanges", "skillChanges", "skipped", "issues", "commit"],
  "additionalProperties": false
}
```

Only successful observed writes belong in memoryChanges/skillChanges. Record failed or unavailable operations in issues; intended changes are not completed ones. An unavailable returned memory id is null and the actual success receipt explains that limitation. A no-op has empty changes, skill operation none, skipped reasons, and no commit.

## Draft a managed workflow

Use only for an evidence-backed, reusable multi-step procedure. Prefer a minimal revision of an existing, owned learned workflow over a competing definition. If a simple fact or preference is enough to change the next action, do not draft a workflow.

1. Write a description that distinguishes a real trigger from the nearest non-trigger, then order the instructions by inputs, decisions, authorized actions, observable proof and when to stop. Use real supported tools, not invented schemas or companion files. Keep private excerpts and task-specific identifiers out of the draft.
2. Walk one supported case and the nearest adjacent non-case from the supplied evidence; record where the new steps change the result and what stays unchanged. Preserve useful metadata and unrelated instructions. Use only supported fields and linkage; do not emulate an absent field by writing files.
3. A draft is not installation. With confirmed ownership and authorized persistence, submit at most one supported operation and inspect the receipt and read-back as described by [Reflection](../SKILL.md). Otherwise report the proposal and capability gap without calling it saved.
