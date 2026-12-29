// What the "Continue in …" button copies: a terminal command that starts an agent in the workspace, or a text for a chat that cannot
// open folders. Only text: a page of the Studio never starts a program with it (no `@/` imports, so tests can load it).
import { answerIn } from "./language.ts";

/** How each agent is started with a first message in its interactive mode. */
const START = { claude: "claude", codex: "codex", gemini: "gemini -i", opencode: "opencode --prompt" } as const;
export type TerminalAgent = keyof typeof START;
export const TERMINAL_AGENTS: { id: TerminalAgent; label: string }[] = [
  { id: "claude", label: "Claude Code" },
  { id: "codex", label: "Codex" },
  { id: "gemini", label: "Gemini" },
  { id: "opencode", label: "OpenCode" },
];

export interface Continued {
  campaign: string;
  version?: string;
  /** From lib/language.ts. */
  language?: string | null;
}

/** The agent first says where things stand, so nothing is changed before the person has asked for something. */
export const continueMessage = (c: Continued): string =>
  `Use the motionmind skill. I want to continue with ${c.version ? `${c.version} of ` : ""}${c.campaign}. Read where it stands, tell me in a few lines, then wait for what I want.${c.language ? ` ${answerIn(c.language)}`.trimEnd() : ""}`;

/** Quoted so that nothing in it means anything to the shell. */
const quote = (text: string, windows: boolean) => `'${text.replaceAll("'", windows ? "''" : "'\\''")}'`;

/** For the terminal of the computer the Studio runs on: PowerShell on Windows, else a POSIX shell. */
export function continueCommand(agent: TerminalAgent, root: string, c: Continued, windows: boolean): string {
  return `cd ${quote(root, windows)}${windows ? ";" : " &&"} ${START[agent]} ${quote(continueMessage(c), windows)}`;
}

const MAX_BREAKDOWN = 6000;

/** For ChatGPT and other chats: what they would otherwise read from the folder. */
export function chatText(o: Omit<Continued, "language"> & { title?: string | null; about: [string, unknown][]; breakdown?: string | null; notes?: string }): string {
  const about = o.about.filter(([, v]) => v !== null && v !== undefined && v !== "").map(([k, v]) => `- ${k}: ${String(v)}`);
  const breakdown = o.breakdown?.trim() ?? "";
  return [
    `I am working on ${o.title ? `“${o.title}”` : "a video"} (${[o.campaign, o.version].filter(Boolean).join(", ")}). You cannot open its files, so this is what there is:`,
    about.join("\n"),
    breakdown && `Breakdown:\n${breakdown.length > MAX_BREAKDOWN ? `${breakdown.slice(0, MAX_BREAKDOWN)}\n… (shortened)` : breakdown}`,
    o.notes && `Review notes still open:\n${o.notes}`,
    "Tell me in a few lines what you understand of it, then wait for my question.",
  ]
    .filter(Boolean)
    .join("\n\n");
}
