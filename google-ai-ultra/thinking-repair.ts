/**
 * pi's step converter starts a thought with empty text and accumulates only
 * `thought_summary` deltas; it also appends every `thought_signature` fragment.
 * OMP's step folder instead copies a thought step's initial `summary` text and
 * keeps only the last signature fragment. The raw SSE observer runs before
 * that folding, so this restores pi's final thinking text and signature.
 *
 * Without it the next same-model request would replay the start summary text
 * and `B` where pi replays no start summary and `AB`.
 *
 * Every thought step is tracked, signed or not, because repair maps steps to
 * `thinking` blocks by order.
 */
import type { AssistantMessage } from "@oh-my-pi/pi-ai";
import { isRecord } from "@oh-my-pi/pi-utils";

interface ThoughtEntry {
  summary: string;
  signature: string;
  sawSignature: boolean;
}

export class ThinkingRepair {
  readonly #entries = new Map<number, ThoughtEntry>();
  readonly #kinds = new Map<number, string>();

  #entry(index: number): ThoughtEntry {
    const existing = this.#entries.get(index);
    if (existing) return existing;
    const entry: ThoughtEntry = { summary: "", signature: "", sawSignature: false };
    this.#entries.set(index, entry);
    return entry;
  }

  /**
   * OMP routes a `thought_signature` delta on an open function call to the call
   * block, while pi only applies one to a thinking block. Only thought steps
   * become entries, so call signatures cannot shift the block mapping.
   */
  #isThought(index: number): boolean {
    const kind = this.#kinds.get(index);
    return kind === undefined || kind === "thought";
  }

  /** Observes one raw SSE event before OMP folds its deltas into the message. */
  observe(event: { data: string }): void {
    let payload: unknown;
    try {
      payload = JSON.parse(event.data);
    } catch {
      return;
    }
    if (!isRecord(payload)) return;
    const index = payload.index;
    if (typeof index !== "number" || !Number.isInteger(index)) return;

    if (payload.event_type === "step.start") {
      const step = payload.step;
      if (!isRecord(step)) return;
      if (typeof step.type === "string") this.#kinds.set(index, step.type);
      if (step.type !== "thought") return;
      const entry = this.#entry(index);
      // pi ignores the start's summary text; only summary deltas count.
      if (typeof step.signature === "string" && step.signature.length > 0) {
        entry.signature = step.signature;
        entry.sawSignature = true;
      }
      return;
    }
    if (payload.event_type !== "step.delta") return;
    const delta = payload.delta;
    if (!isRecord(delta)) return;
    // A summary delta may open a thought before its start; keep its position.
    if (delta.type === "thought_summary") {
      if (!this.#isThought(index)) return;
      const entry = this.#entry(index);
      const text =
        isRecord(delta.content) && delta.content.type === "text" && typeof delta.content.text === "string"
          ? delta.content.text
          : "";
      entry.summary += text;
      return;
    }
    if (delta.type !== "thought_signature" || typeof delta.signature !== "string") return;
    if (!this.#isThought(index)) return;
    const entry = this.#entry(index);
    entry.signature += delta.signature;
    entry.sawSignature = true;
  }

  /** Restores pi's delta-only summary and concatenated signature on each thinking block. */
  repair(message: AssistantMessage): void {
    const entries = [...this.#entries.entries()]
      .sort(([left], [right]) => left - right)
      .map(([, entry]) => entry);
    let thoughtIndex = 0;
    for (const block of message.content) {
      if (block.type !== "thinking") continue;
      const entry = entries[thoughtIndex++];
      if (!entry) continue;
      block.thinking = entry.summary;
      if (entry.sawSignature) block.thinkingSignature = entry.signature;
    }
  }
}
