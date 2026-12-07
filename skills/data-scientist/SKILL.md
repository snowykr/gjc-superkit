---
name: data-scientist
description: "Processes and analyzes data with resident-kernel engines (DuckDB, Polars) and one-shot tools. Use for CSV/parquet/JSON analysis, group-by/join/aggregation, time series, distributions, cleaning, or plotting a dataset."
disable-model-invocation: true
---

# Data Scientist: Hybrid-Engine Data Processing

Resolve relative reference paths from this skill's directory, not the project working directory; use `skill://data-scientist/<relative-path>` with `read`. Cross-skill reads use `skill://<name>`. Workflow labels such as `/visual-qa` name skills to load, not shell commands or guaranteed slash-command APIs.

Answer data questions through the cheapest engine and surface that can prove the answer, and
decide where the computation should live before touching the data.

## Execution surfaces: resident kernel first

Keep repeated queries in a resident kernel to reuse the connection and avoid rescanning the
input. Use an existing isolated environment for large or crash-prone queries, or batch queries
in one process when there is no kernel. Read [execution surfaces](references/execution-surfaces.md)
before the first query for package probes and engine-specific constraints.

## Engine selection

- **DuckDB** for SQL-shaped work: direct file queries, joins, aggregation, subqueries,
  window functions. It queries CSV/Parquet/JSON in place without loading, spills to disk
  past its memory limit, and reads remote files with the same syntax.
- **Polars** when the pipeline is DataFrame-shaped: expression-chain transforms, reshapes,
  streaming datasets past RAM — resident in the Python kernel when already installed.
  Read `references/polars-lane.md` — the current 1.x API differs from widely-memorized
  older spellings.
- **numpy** when numeric work goes beyond SQL/DataFrame aggregation: statistical tests,
  linear algebra, FFT, random sampling.
- **matplotlib** for standalone PNG charts in kernels, files or documents when installed;
  HTML with static markup/SVG via `skill://visualize` for self-contained browser artifacts.
  Read `references/visualization.md` first either way; it carries the quality bar and a
  mandatory visual check.

Performance folklore ("X is Nx faster at filtering") varies with data shape, cardinality,
and hardware. When the engine choice materially matters, measure on the actual data instead
of trusting remembered multipliers.

## Placement: decide where the computation lives

Probe input size and available memory before an eager load. Use
[placement](references/placement.md) to choose a resident table, direct scan, bounded streaming
or remote aggregation. Never load a working set larger than available RAM.

## Hard rules

- **Prefer DuckDB and Polars** for the workloads this skill covers. Use pandas when the
  user or project explicitly requires it, or when it is the only available installed
  engine that can answer the question exactly; check availability first and state that
  choice. A DuckDB `.df()` conversion requires installed pandas; otherwise use `.pl()`
  via Arrow when that path is available.
- Excel files are not read directly: export to CSV or Parquet first.

## Output contract

Answer the question. Retain query, input identity, grain, filters, and null/duplicate handling;
report row counts and timing for anything heavy. Stop without extra exploration. Chart when asked, or
when the answer is a shape (trend, distribution, comparison) that prose cannot carry — then
follow `references/visualization.md` including its visual QA step.

## References

| Read | When |
| --- | --- |
| `references/polars-lane.md` | DataFrame-shaped pipeline or data past RAM: current API, Arrow handoff, package sets |
| `references/visualization.md` | before any chart: type selection, quality bar, CJK fonts, visual QA |
| `references/uv-setup.md` | uv missing or broken on this machine |

## CLI fallback

Set `SKILL_DIR` to the observed absolute directory containing this skill's `SKILL.md`, resolved with `read` on `skill://data-scientist`; OMP does not set this shell variable automatically.

When no kernel exists, `python3 "$SKILL_DIR/scripts/quick-query.py" <file> [SQL]` (`--filter <polars-sql-expr>`, `--describe`) is a one-shot fallback only after Python 3.11+, duckdb, polars, pyarrow, typer and rich are confirmed installed. No automatic uv dependency resolution is required. Supports CSV, Parquet, JSON and NDJSON. Read its argument parsing before invoking; record query, grain, row counts, exclusions and elapsed time. Missing engines do not justify approximate or invented results.
