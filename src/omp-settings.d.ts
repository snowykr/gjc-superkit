// Host-provided exports consumed by the extension (OMP 18.19).
// These declarations have no runtime implementation or package dependency.
declare module "@oh-my-pi/pi-coding-agent/config/registry" {
  export interface Setting {
    get(scope: object): unknown;
    provenance(scope: object): string;
    override(scope: object, value: unknown): void;
    clearOverride(scope: object): void;
  }
  export function lookup(id: string): Setting | undefined;
}

declare module "@oh-my-pi/pi-coding-agent/config/settings" {
  export function findScopedSettings(cwd?: string, agentDir?: string): object | undefined;
}

declare module "@oh-my-pi/pi-coding-agent/session/magic-keywords" {
  export function containsMagicKeyword(text: string, word: string): boolean;
  export function magicKeywordRanges(text: string, words: readonly string[]): readonly { readonly from: number; readonly to: number }[];
}

declare module "@oh-my-pi/pi-coding-agent/tools/path-utils" {
  export function expandPath(path: string): string;
  export function resolveReadPath(path: string, cwd: string): Promise<string>;
  export function splitPathAndSelPreferringLiteral(path: string, cwd: string): Promise<{ readonly path: string }>;
  export function splitMixedUrlPathList(path: string, cwd: string, isUrl: (part: string) => boolean): Promise<string[] | null>;
  export function splitDelimitedPathEntry(path: string, cwd: string, options?: {
    readonly routedUrlPredicate?: (part: string) => boolean;
  }): Promise<string[] | null>;
}

declare module "@oh-my-pi/pi-coding-agent/internal-urls" {
  export class InternalUrlRouter {
    static instance(): InternalUrlRouter;
    normalize(path: string): string;
    canResolve(path: string): boolean;
    split(path: string): { readonly path: string };
  }
  export function parseInternalUrl(path: string): URL & { readonly rawHost: string };
  export class SkillProtocolHandler {
    complete(): Promise<readonly { readonly value: string; readonly description?: string }[]>;
  }
}

declare module "@oh-my-pi/pi-tui/driver/input/decoder" {
  export function decodeInput(data: string, options?: { readonly kitty?: boolean }): readonly (
    { readonly type: "key"; readonly key: { readonly id: string; readonly kind: string } } |
    { readonly type: "paste" | "mouse" | "focus" | "resize" }
  )[];
}
