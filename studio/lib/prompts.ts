// Agent prompts from the starter-kit templates (no node imports: shared by the Starter kit page, server pages and tests).
import type { Review } from "../core/review.ts";
import { timecode } from "../core/timecode.ts";
import { answerIn } from "./language.ts";

/**
 * Replace {{field}}; drop a line whose placeholders all came out empty, so unused fields leave no stub. A multi-line
 * value (a list of review notes) starts on its own line instead of running on from the label.
 */
export function fillTemplate(template: string, values: Record<string, string>): string {
  return template
    .split("\n")
    .filter((line) => {
      const keys = [...line.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]);
      return !keys.length || keys.some((k) => (values[k] ?? "").trim());
    })
    .map((line) =>
      line.replace(/\{\{(\w+)\}\}/g, (_, k) => {
        const v = (values[k] ?? "").trim();
        return v.includes("\n") ? `\n${v}` : v;
      }),
    )
    .map((line) => line.replace(/[ \t]+\n/g, "\n"))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** The Starter kit's format choices; the first is the default. */
export const FORMAT_OPTIONS = ["9:16 (1080×1920, Reels/TikTok)", "16:9 (1920×1080)", "1:1 (1080×1080)", "4:5 (1080×1350, feed)"];

export const formatFor = (aspect: string | null | undefined): string | undefined => (aspect ? FORMAT_OPTIONS.find((o) => o.startsWith(`${aspect} `)) : undefined);

/** Open review comments (and a changes-requested note) as a list an agent can work through, in video order. */
export function reviewNotes(review: Review): string {
  const open = review.comments
    .filter((c) => !c.resolved_at)
    .sort((a, b) => (a.at_s ?? Infinity) - (b.at_s ?? Infinity) || a.id - b.id)
    .map((c) => `- ${c.at_s === null ? "whole video" : timecode(c.at_s)}: ${c.text.replace(/\s*\n\s*/g, " ")} (#${c.id}, ${c.by})`);
  const verdict = review.verdict?.status === "changes_requested" && review.verdict.note ? [`- Overall (${review.verdict.by}): ${review.verdict.note}`] : [];
  return [...verdict, ...open].join("\n");
}

/** Link that opens the Starter kit on `kit` with these values filled in (empty values are left out). */
export function starterHref(kit: string, values: Record<string, string | undefined>): string {
  const q = new URLSearchParams({ kit });
  for (const [k, v] of Object.entries(values)) if (v?.trim()) q.set(k, v);
  return `/starter?${q}`;
}

/** What someone asks for in the agent window (`new`) or in the agent box on a page; the person only writes the rest. */
export type Ask =
  | { kind: "new" }
  /** The next version of a campaign; `from` is null while it has no finished version. */
  | { kind: "next"; campaign: string; next: number; from: string | null }
  /** A version that exists but is still empty. */
  | { kind: "build"; campaign: string; version: string };

/** The message the agent box sends. It is shown in the chat as is, so it stays short; the workflow rules are in the skill. */
export function askMessage(ask: Ask, text: string, format = ""): string {
  const said = text.trim();
  if (ask.kind === "new") return [said, format && `Format: ${format}`].filter(Boolean).join("\n\n");
  if (ask.kind === "build") return [`Build ${ask.version} of ${ask.campaign}. Its HyperFrames project is already there, still empty.`, said].filter(Boolean).join("\n\n");
  if (!ask.from) return [`Make v${ask.next} of ${ask.campaign}.`, said].filter(Boolean).join("\n\n");
  const changes = said || "see the attached files";
  return `Make v${ask.next} of ${ask.campaign}, starting from ${ask.from}. Leave ${ask.from} as it is, and keep everything I don't mention.\n\nWhat changes:${/\n|^- /.test(changes) ? "\n" : " "}${changes}`;
}

/** Finished work to bring in; how is in the agent's brief (core/agent.ts). Often sent without a word, so the language is said. */
export const importMessage = (text: string, language: string | null = null): string => [`Import my finished work into MotionMind. ${answerIn(language)}`.trimEnd(), text.trim()].filter(Boolean).join("\n\n");

/** A chat message about a project picked from the list. The person's words come first: they become the title in the history. */
export function projectMessage(project: { campaign: string; from: string | null }, text: string): string {
  return [text.trim(), `Existing project: ${project.campaign} (${project.from ? `latest version ${project.from}` : "no finished version yet"})`].filter(Boolean).join("\n\n");
}

/** The project a message made by projectMessage is about. */
export const askedProject = (text: string): string | null => /(?:^|\n)Existing project: ([a-z0-9-]+\/[a-z0-9-]+) \([^\n]*\)$/.exec(text)?.[1] ?? null;

/** Suggestions for an empty chat: the ones about "this version" only where one is open. */
export function chatStarters(pathname: string): string[] {
  const page = pathname.split("/")[1];
  if (page === "r") return ["Explain how this version was made", "Fix the open review comments on this version", "Make the next version of this one. What changes: "];
  if (page === "c") return ["What was made in this campaign so far?", "Make the next version. What changes: "];
  return ["What is in this workspace?", "Which versions still need work?"];
}
