// SPDX-License-Identifier: MIT

import { buildClaudeSystemPrompt } from "./claude-shared.js";

export function buildClaudeHaiku55Prompt(options) {
  return buildClaudeSystemPrompt({
    ...options,
    compact: true,
    work: options.selectedTools.includes("web_search")
      ? "Use the environment date and `web_search` to verify time-sensitive or 'latest' claims. Skip search for fixed facts."
      : undefined,
    style: "Keep caveats short. Prefer prose unless structure helps; omit filler and recaps. Call out earlier errors only if they change the user's code, conclusions, or decisions.",
  });
}
