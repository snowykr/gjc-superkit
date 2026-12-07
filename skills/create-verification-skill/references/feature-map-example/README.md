# Example feature map: Notes

This is an illustrative map for a fictional app, not a bundled harness or evidence from a run. A real map uses its project's actual commands and surfaces.

## Baseline and evidence

- Launch the exact build against an empty, disposable data directory and an owned loopback endpoint. Seed `Quarterly plan` with body `Draft budget` and a separate `Grocery list` note. Use the guide's read-only doctor to confirm build, endpoint, and data directory before driving.
- Prefer browser roles and accessible names. Let each file name its additional preconditions. Record the feature ID, build, actions, expected and observed state, and the entry points exercised. Retain UI screenshots or accessible snapshots and command transcripts outside the disposable directory.
- Record the exact missing prerequisite for an unreachable entry point. Don't count one route as coverage of a second. Clean only the owned instance and fixtures; confirm evidence still exists after teardown.

## Features

- [Create a note](create-note.md): save, cancellation, and persistence.
- [Search notes](search.md): title/body matching, empty and cleared controls, and CLI parity.
