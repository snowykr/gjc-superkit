import { dirname, join } from "node:path";
import { messageText, nativeSkillDetails, nativeSkillHeader, nativeSkillInvocation, nativeSkillPrompt, projectText, sameSkillPath } from "./native-skill";
import type { SuperApi, SuperContext } from "./super";
import { registerSuperstackSkillGate } from "./superstack-skills";

const name = "superstack";
const stateType = "omp-superstack:state";
const policyTag = "omp-superstack-policy";
const disabledFlag = "omo-ulw-workflows-disabled";
const nativePrefix = /^\s*\/skill:superstack(?=\s|$)\s*/;
const nativeToken = /(?:^|\s)\/skill:superstack(?=\s|$)/;
const stackPrefix = /^\s*\/?superstack(?=\s|$)\s*/i;
const nativeHeader = nativeSkillHeader(name);
type Message = Record<string, unknown>;
type Skill = {
  readonly path: string;
  readonly body: () => string;
  readonly visible: (text: string) => string;
};
type Preparation = {
  readonly prompt: string;
  readonly source?: "interactive" | "rpc" | "extension";
  readonly specialist: boolean;
};
type NativeTurn = { readonly text: string; readonly timestamp: unknown; readonly args: string; readonly initial: boolean };

export function superstackPrefix(text: string): string | undefined {
  return stackPrefix.exec(text)?.[0];
}

const isUser = (message: Message) => message.role === "user"
  ? message.attribution !== "agent" && message.synthetic !== true
  : message.role === "custom" && message.customType === "skill-prompt" && message.attribution === "user";

export function createSuperstack(pi: SuperApi, skill: Skill, keyword?: (text: string, timestamp: unknown) => boolean) {
  const directory = dirname(skill.path);
  const disabled = () => Boolean(pi.getFlag(disabledFlag));
  const admitted = () => pi.getCommands().some(command =>
    command.source === "skill" && command.name === `skill:${name}` && sameSkillPath(command.path, skill.path));
  let sessionId: string | undefined;
  let enabled = false;
  let pending: Preparation | undefined;
  let specialist = false;
  let nativeTurn: NativeTurn | undefined;
  let controlTurn = false;
  let initialCli = true;
  let keywordActive = false;
  let catalogChanged = false;
  const active = (ctx: SuperContext) => ctx.agent.kind === "main" && !disabled() &&
    ctx.sessionManager.getSessionId() === sessionId && (enabled || keywordActive);
  const skills = registerSuperstackSkillGate(pi, dirname(directory), active);

  const refreshCatalog = async (ctx: SuperContext) => {
    if (!catalogChanged) return;
    catalogChanged = false;
    await skills.refresh(ctx);
  };
  const clearKeyword = (ctx: SuperContext) => {
    if (keywordActive) {
      keywordActive = false;
      skills.sync(ctx);
    }
  };
  // Aborted turns skip session_stop. Clear the temporary grant on either
  // terminal event, before the frontend can query the next command catalog.
  pi.on("agent_end", async (_event, ctx) => {
    clearKeyword(ctx);
    await refreshCatalog(ctx);
  });
  pi.on("session_stop", (_event, ctx) => {
    clearKeyword(ctx);
    return undefined;
  });

  const restore = (ctx: SuperContext, refresh = false) => {
    const previous = enabled;
    sessionId = ctx.sessionManager.getSessionId();
    enabled = ctx.agent.kind === "main" && ctx.sessionManager.getBranch().findLast(entry =>
      entry.type === "custom" && entry.customType === stateType && typeof entry.data === "boolean")?.data === true;
    pending = undefined;
    specialist = false;
    nativeTurn = undefined;
    controlTurn = false;
    initialCli = true;
    keywordActive = false;
    catalogChanged = false;
    skills.sync(ctx);
    if (refresh && previous !== enabled) {
      catalogChanged = true;
      return refreshCatalog(ctx);
    }
  };
  const sync = (ctx: SuperContext) => {
    if (sessionId !== ctx.sessionManager.getSessionId()) restore(ctx);
  };
  const setEnabled = (next: boolean, ctx: SuperContext) => {
    if (next === enabled) return false;
    pi.appendEntry(stateType, next);
    enabled = next;
    catalogChanged = true;
    skills.sync(ctx);
    return true;
  };
  const control = async (args: string, ctx: SuperContext) => {
    const next = args !== "off";
    if (next && disabled()) {
      ctx.ui.notify(`Superstack routing is disabled by --${disabledFlag}.`, "info");
    } else {
      if (!next) {
        nativeTurn = undefined;
        controlTurn = false;
        keywordActive = false;
      }
      if (setEnabled(next, ctx)) {
        await ctx.sessionManager.ensureOnDisk?.();
        await refreshCatalog(ctx);
      }
      ctx.ui.notify(next ? "Superstack enabled for this branch." : "Superstack disabled for this branch.", "info");
    }
    return { handled: true };
  };

  pi.registerCommand(name, {
    description: "Enable branch-local skill routing for an optional task, or use off to disable it",
    handler: async (raw, ctx) => {
      if (ctx.agent.kind !== "main") return;
      sync(ctx);
      const args = raw.trim();
      if (!args || args === "off") {
        await control(args, ctx);
      } else {
        if (!disabled() && setEnabled(true, ctx)) await refreshCatalog(ctx);
        await pi.sendUserMessage(`superstack ${args}`);
      }
    },
  });

  function nativeDetails(message: Message) {
    const details = nativeSkillDetails(message);
    if (details?.name === name && sameSkillPath(details.path, skill.path)) return details;
  }

  function nativeMessage(details: ReturnType<typeof nativeDetails>, text: string) {
    if (!details) return;
    const envelope = nativeSkillInvocation(text);
    if (envelope?.name !== name || !sameSkillPath(join(envelope.directory, "SKILL.md"), details.path)) return;
    return { args: envelope.args, explicit: details.prompt === undefined || nativeToken.test(skill.visible(details.prompt)) };
  }

  const instruction = (modeControl: boolean, user: Message | undefined): Message => {
    let text = "This request changes only the Superstack setting. Acknowledge it without beginning, inventing, or resuming work.";
    if (!modeControl) {
      // The native skill and automatic routing share the same opening section.
      const route = /^## Route the request\r?\n([\s\S]+?)(?=^## )/m.exec(skill.body())?.[1].trim();
      if (!route) throw new Error(`${skill.path}: missing Superstack routing section`);
      const source = admitted() ? `Packaged Superstack directory: ${JSON.stringify(directory)}`
        : "The packaged Superstack skill is not admitted by native OMP; its bundled procedures are unavailable this turn.";
      text = `<${policyTag}>\n${source}\n\n${route}\n</${policyTag}>`;
    }
    return { role: "developer", attribution: "agent", timestamp: user?.timestamp ?? 0, content: [{ type: "text", text }] };
  };

  return {
    restore,
    active,
    skills,
    input(text: string, ctx: SuperContext) {
      sync(ctx);
      const blocked = skills.input(text, ctx);
      if (blocked) return blocked;
      if (ctx.agent.kind !== "main") return;
      const prefix = superstackPrefix(text);
      const native = nativePrefix.exec(text)?.[0];
      if (!prefix && !native) return;
      if (native) {
        const args = text.slice(native.length).trim();
        // Keep host native dispatch (including its exact body) when routing is disabled.
        if (!disabled() && admitted() && (!args || args === "off")) return control(args, ctx);
        return;
      }
      const args = text.slice(prefix?.length ?? 0).trim();
      if (!args || args === "off") return control(args, ctx);
      if (!disabled()) setEnabled(true, ctx);
      // Keep the original arguments, attribution, and attachments in the host's ordinary input path.
      return { text: text.replace(/^(\s*)\//, "$1") };
    },
    prepare(next: Preparation, ctx: SuperContext) {
      if (ctx.agent.kind !== "main") return;
      sync(ctx);
      // The host can repeat preparation when its base policy changes. Keep the input provenance.
      if (pending?.prompt === next.prompt && next.source === undefined) return;
      pending = next.prompt.includes(nativeHeader) ||
        (initialCli && next.source === undefined && (nativePrefix.test(next.prompt) || stackPrefix.test(next.prompt))) ? next : undefined;
      specialist = next.specialist;
      nativeTurn = undefined;
      controlTurn = false;
    },
    project(messages: Message[], ctx: SuperContext): Message[] | undefined {
      if (ctx.agent.kind !== "main") return;
      sync(ctx);
      const routingDisabled = disabled();
      const latest = messages.findLastIndex(isUser);
      const user = messages[latest];
      const current = pending;
      // before_agent_start sees text only. Match that preparation to the
      // delivered user messages, not a formatted envelope found in history.
      const text = user && (current || nativeTurn || keyword) ? messageText(user) : "";
      if (current && user) {
        let remaining = current.prompt;
        const delivered: { readonly message: Message; readonly text: string }[] = [];
        for (let index = latest; index >= 0; index--) {
          const message = messages[index];
          if (!isUser(message)) continue;
          const part = index === latest ? text : messageText(message);
          if (remaining === part) {
            delivered.push({ message, text: part });
            remaining = "";
            break;
          }
          if (!remaining.endsWith(`\n\n${part}`)) break;
          delivered.push({ message, text: part });
          remaining = remaining.slice(0, -(part.length + 2));
        }
        if (!remaining) pending = undefined;
        if (!remaining && current.source !== "extension") {
          for (const delivery of delivered.reverse()) {
            const expanded = nativeMessage(nativeDetails(delivery.message), delivery.text);
            if (!expanded?.explicit || !admitted()) continue;
            if (!routingDisabled) setEnabled(expanded.args.trim() !== "off", ctx);
            if (delivery.message === user) {
              nativeTurn = { text, timestamp: user.timestamp, args: expanded.args, initial: false };
            }
          }
          if (!nativeTurn && delivered.length === 1 && initialCli &&
            current.source === undefined && user.role === "user" && user.attribution === "user" &&
            (ctx.mode === "print" || ctx.mode === "json" || ctx.mode === "tui") &&
            process.argv.slice(2).some(argument => argument.trim() === text.trim())) {
            // These frontends can pass positional text straight to the session.
            // sendUserMessage also bypasses input, so attribution alone isn't proof.
            initialCli = false;
            const rawNative = nativePrefix.exec(text)?.[0];
            const prefix = superstackPrefix(text);
            if (rawNative && admitted()) {
              const args = text.slice(rawNative.length).trim();
              if (!routingDisabled) setEnabled(args !== "off", ctx);
              nativeTurn = { text, timestamp: user.timestamp, args, initial: true };
            } else if (prefix) {
              const args = text.slice(prefix.length).trim();
              controlTurn = !args || args === "off";
              if (args === "off" || !routingDisabled) setEnabled(args !== "off", ctx);
            }
          }
        }
      }

      const native = nativeTurn?.text === text && nativeTurn.timestamp === user?.timestamp ? nativeTurn : undefined;
      const nativeOff = native?.args.trim() === "off" && !routingDisabled;
      const oneTurn = Boolean(!routingDisabled && !specialist && !native && user && keyword?.(text, user.timestamp));
      if (keywordActive !== oneTurn) {
        keywordActive = oneTurn;
        skills.sync(ctx);
      }
      const route = !routingDisabled && !specialist && !native && (keywordActive || enabled);
      const ownControl = controlTurn || nativeOff;
      const skillsClosed = !active(ctx);
      const closedSkill = (message: Message) => {
        const details = skillsClosed && nativeSkillDetails(message);
        return details && skills.owns(details.path);
      };
      const closedDirective = (message: Message) => skillsClosed &&
        message.role === "custom" && message.customType === "omo-ultrawork:directive" &&
        typeof message.content === "string" && /<omp-(?:refactor|unslop)-pointer>/.test(message.content);
      if (!route && !ownControl && !native?.initial &&
        !messages.some(message => nativeDetails(message) || closedSkill(message) || closedDirective(message))) return;

      const projected: Message[] = [];
      let changed = false;
      for (const [index, message] of messages.entries()) {
        if (index === latest && (route || ownControl)) {
          projected.push(instruction(ownControl, user));
          changed = true;
        }
        if (index === latest && native?.initial && !nativeOff) {
          projected.push(...projectText(message, nativeSkillPrompt(name, skill.body(), directory, native.args)));
          changed = true;
          continue;
        }
        if (closedSkill(message)) {
          const args = nativeSkillInvocation(messageText(message))?.args ?? "";
          projected.push(...projectText(message, args));
          changed = true;
          continue;
        }
        if (closedDirective(message)) {
          const remaining = messageText(message).replace(/<omp-(refactor|unslop)-pointer>[\s\S]*?<\/omp-\1-pointer>/g, "").trim();
          projected.push(...projectText(message, remaining));
          changed = true;
          continue;
        }
        const details = nativeDetails(message);
        if (!details || (index === latest && native && !nativeOff)) {
          projected.push(message);
          continue;
        }
        const invocation = nativeMessage(details, messageText(message));
        if (!invocation) {
          projected.push(message);
          continue;
        }
        const args = invocation.args.trim() === "off" ? "" : invocation.args;
        projected.push(...projectText(message, args));
        changed = true;
      }
      if (route && latest === -1 && messages.length) {
        // Compaction/retry can resume from a summary with no retained user row.
        // Keep the mode available but never infer a new task from the summary.
        projected.push(instruction(false, undefined));
        changed = true;
      }
      return changed ? projected : undefined;
    },
  };
}
