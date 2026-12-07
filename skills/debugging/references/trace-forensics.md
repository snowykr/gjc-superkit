# Recorded trace forensics

Use this to diagnose an existing CPU profile, trace, heap snapshot or spindump. Treat the capture as fixed evidence. Do not attach to the process, replay the workload, install a parser or patch the product for an artifact-only request.

1. **Identify what was captured.** Check the format, process or thread identities, time range, sampling or event units and available build and symbol metadata. Read with an available format-aware tool. For a large capture, reduce it to a queryable summary in authorized scratch space; preserve the original and enough sample, frame, thread or object IDs to trace a finding back to it.
2. **Trace the signal, not just the top entry.**
   - **CPU profile:** separate time or samples in the frame itself from the cost of its callees. Follow the relevant hot call path to its owning caller. Don't treat CPU samples as wall time unless the capture supports it.
   - **Heap snapshot:** follow the strong references that keep the relevant objects reachable to a garbage-collection root. Separate what the objects retain from their count or shallow size. A single snapshot can show retention, not growth across time.
   - **Spindump or timeline:** locate the affected thread and interval. Separate on-CPU activity from waiting; follow the recorded wait reason or dependency where available. A blocked stack alone does not identify the owner of the delay.
3. **Attribute and test the explanation.** Map the relevant stack or event to the captured build's symbols, source maps or source. If that fails, give the observed frame or event without guessing a source line. When a comparable capture already exists, align workload, process/build and measurement window before comparing the same signal. Say what the observations establish and mark a causal explanation the recording cannot distinguish as a hypothesis.

Report the artifact and scope, the reduced evidence with units or path, the mapped owner where available, and what corroborated the cause or remains missing. A request about a live process instead uses the live debugging workflow.

See [attribution](../../superstack/ATTRIBUTION.md) for the source playbook.
