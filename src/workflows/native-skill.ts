import { realpathSync } from "node:fs";

type Message = Record<string, unknown>;

export function sameSkillPath(path: string | undefined, installed: string): boolean {
  if (path === installed) return true;
  if (!path) return false;
  try {
    return realpathSync(path) === realpathSync(installed);
  } catch (error) {
    if (error instanceof Error && "code" in error && (error.code === "ENOENT" || error.code === "ENOTDIR")) return false;
    throw error;
  }
}

export const skillInvocationHeader = /^\s*\[IMPORTANT: User invoked the "([^"\r\n]+)" skill; follow its instructions\. Full skill below\.\]\r?\n\r?\n/;
const skillInvocationFooter = /\r?\n\r?\n---\r?\n\r?\n\[Skill directory: ([^\r\n]+)\]\r?\nResolve relative paths in this skill[^\r\n]*(?:\r?\n(?:[ \t]*\r?\n)*User: ([\s\S]*))?$/;

export function nativeSkillInvocation(text: string) {
  const header = skillInvocationHeader.exec(text);
  if (!header) return;
  const footer = skillInvocationFooter.exec(text.trimEnd());
  if (footer && footer.index >= header[0].length) {
    return { name: header[1], body: text.slice(header[0].length, footer.index).trim(), directory: footer[1], args: footer[2] ?? "" };
  }
}

export function nativeSkillHeader(name: string): string {
  return `[IMPORTANT: User invoked the "${name}" skill; follow its instructions. Full skill below.]`;
}

export function nativeSkillPrompt(name: string, body: string, directory: string, args: string): string {
  return `${nativeSkillHeader(name)}\n\n${body}\n\n---\n\n[Skill directory: ${directory}]\nResolve relative paths in this skill against this absolute directory.${args ? `\nUser: ${args}` : ""}`;
}

export function nativeSkillDetails(message: Message) {
  if (message.role !== "custom" || message.customType !== "skill-prompt" || message.attribution !== "user") return;
  const { details } = message;
  if (typeof details !== "object" || details === null || !("name" in details) || typeof details.name !== "string" ||
    !("path" in details) || typeof details.path !== "string") return;
  return { name: details.name, path: details.path, prompt: "prompt" in details && typeof details.prompt === "string" ? details.prompt : undefined };
}

export function messageText(message: Message): string {
  if (typeof message.content === "string") return message.content;
  if (!Array.isArray(message.content)) return "";
  return message.content.map((block: unknown) =>
    typeof block === "object" && block !== null && "type" in block && block.type === "text" &&
    "text" in block && typeof block.text === "string" ? block.text : "").join("");
}

export function projectText(message: Message, text: string): Message[] {
  if (!Array.isArray(message.content)) return text ? [{ ...message, content: text }] : [];
  let replaced = false;
  const content = message.content.flatMap((block: unknown) => {
    if (typeof block !== "object" || block === null || !("type" in block) || block.type !== "text") return [block];
    if (replaced || !text) return [];
    replaced = true;
    return [{ type: "text", text }];
  });
  if (text && !replaced) content.unshift({ type: "text", text });
  return content.length ? [{ ...message, content }] : [];
}
