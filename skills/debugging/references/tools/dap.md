# OMP debug — DAP investigation

Use the native `debug` tool for structured Debug Adapter Protocol (DAP) sessions. Read its live schema or `debug --help` for actions, arguments and units.

## Interface choice and adapters

Verify that the installed adapter and launch configuration match the actual runtime. Use browser tooling for browser runtime bugs; Bun needs WebKit Inspector, not a V8 adapter. Do not assume Xcode ships a usable `lldb-dap`. If no compatible adapter exists, report the gap and choose an available diagnostic tool that answers the hypothesis rather than installing one implicitly.

## Verify the actual stop

Before changing debugger or target state, refresh the target identity and stop reason. A successful launch or accepted breakpoint does not prove that it bound or stopped. For a pending breakpoint, check loaded sources, path mapping and symbols. Use only frames and scopes returned for the current stop; reacquire them after execution resumes. If the program exits, preserve exit or crash evidence before relaunching.

## Cleanup and protocol quirks

Follow the [shared ownership and cleanup policy](../methodology/09-cleanup.md). Use the adapter's documented detach when attached to a user process; if safe detach is unavailable, report it rather than terminating the process. Verify debugger state and target liveness afterward.
