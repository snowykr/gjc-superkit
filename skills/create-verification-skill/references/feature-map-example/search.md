# Search notes

Find notes by title or body and distinguish a genuine empty result from a failed search.

## Sub-features

- `search-match`: Match title and body and open the right result.
- `search-empty`: Show no results for a query absent from the fixture.
- `search-clear`: Restore the recent list.
- `search-cli`: Return matching records and an empty array through the terminal.

## How to get to it (user POV)

- Choose **Search** in the toolbar or press `/` outside an editable field.
- Run the note application's terminal search command.

## Driving it with the browser and CLI

**Preconditions:** Doctor confirms the expected build and seed. Neither seeded note mentions `volcano`.

1. Open search using **Search**. Type `quarterly` in **Search notes** and wait for results. The list includes **Quarterly plan** but not **Grocery list**. Change the query to `budget`; the same result appears with a body match. Open it and confirm both its title and body in the editor.
2. Reopen search with `/` outside the editor. Search for `volcano` and wait for the completed **No matching notes** status, not an empty list during loading. Choose **Clear search** and confirm the query clears and **Recent notes** returns.
3. In an isolated terminal using the same disposable fixture, the fictional CLI's `notes search quarterly --format json` should exit `0` and return exactly the `Quarterly plan` record. `notes search volcano --format json` should exit `0` and return `[]`. Capture action and observation for both; a nonzero exit isn't an empty result.

## Gotchas

- Wait on results or an explicit empty status rather than a fixed delay.
- If the CLI cannot access the approved fixture safely, report that entry point as unreachable; a browser result does not prove CLI parity.
