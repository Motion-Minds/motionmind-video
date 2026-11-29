// Agent prompts from the starter-kit templates (no node imports: shared by the Starter kit page, server pages and tests).
import type { Review } from "../core/review.ts";
import { timecode } from "../core/timecode.ts";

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
