// The campaigns in the workspace, changed last first, for "Existing project" in the agent window. Asked each time the list opens,
// so a version made a moment ago counts.
import { toCard } from "@/lib/cards";
import { listCampaigns } from "@/lib/hub";
import type { Project } from "@/lib/projects";

export const dynamic = "force-dynamic";

export function GET() {
  const projects = listCampaigns().map((c): Project => {
    const latest = c.runs.find((r) => r.kind !== "empty");
    const card = latest && toCard(latest);
    return {
      campaign: `${c.brand}/${c.campaign}`,
      next: c.nextVersion,
      from: latest?.version ?? null,
      title: card?.title ?? null,
      versions: c.runs.length,
      changedMs: Math.max(0, ...c.runs.map((r) => r.changedMs)),
      mp4Url: card?.mp4Url ?? null,
      imageUrl: card?.imageUrl ?? null,
    };
  });
  return Response.json({ projects: projects.sort((a, b) => b.changedMs - a.changedMs) });
}
