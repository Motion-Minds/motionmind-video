// Server side: ready-to-copy prompts for a version or a campaign, built from the store's starter kits.
import type { Review } from "@/core/review";
import { listStarterKits } from "@/lib/hub";
import { fillTemplate, formatFor, reviewNotes, starterHref } from "@/lib/prompts";

export interface AgentPrompt {
  id: string;
  label: string;
  hint: string;
  text: string;
  /** Same prompt opened in the Starter kit for editing. */
  editHref: string;
}

function build(kitId: string, values: Record<string, string | undefined>, label: string, hint: string): AgentPrompt | null {
  const kit = listStarterKits().find((k) => k.id === kitId);
  if (!kit) return null;
  const clean = Object.fromEntries(Object.entries(values).filter((e): e is [string, string] => Boolean(e[1])));
  return { id: kitId, label, hint, text: fillTemplate(kit.template, clean), editHref: starterHref(kitId, clean) };
}

/** Name left for the agent to choose; the Studio prefers named versions (v3-new-hook) over bare numbers. */
const nextVersion = (n: number) => `v${n}-<short-name>`;

/** Prompts for one version: revise it (only when there is something to revise), or start the next version from it. */
export function versionPrompts(o: { brand: string; campaign: string; version: string; aspect: string | null; review: Review; nextVersion: number }): AgentPrompt[] {
  const notes = reviewNotes(o.review);
  const revise = notes
    ? build("revision", { brand: o.brand, campaign: o.campaign, run: o.version, notes }, "Copy prompt to revise this version", "Your open review notes, in video order, for the agent to fix in this version.")
    : null;
  const next = build(
    "new-version",
    {
      brand: o.brand,
      campaign: o.campaign,
      version: nextVersion(o.nextVersion),
      change: notes || undefined,
      format: formatFor(o.aspect),
      extra: `Start from ${o.version}.`,
    },
    `Copy prompt to make v${o.nextVersion}`,
    notes ? "A new version that takes these review notes as its changes." : "A new version based on this one; add what should change.",
  );
  return [revise, next].filter((p): p is AgentPrompt => p !== null);
}

export function campaignPrompt(o: { brand: string; campaign: string; nextVersion: number; aspect: string | null }): AgentPrompt | null {
  return build(
    "new-version",
    { brand: o.brand, campaign: o.campaign, version: nextVersion(o.nextVersion), format: formatFor(o.aspect) },
    `Copy prompt for v${o.nextVersion}`,
    "Ask your agent to make the next version of this campaign.",
  );
}
