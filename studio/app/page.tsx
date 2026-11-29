import { RunsOverview } from "@/components/RunsOverview";
import { Term } from "@/components/Term";
import { listCampaigns } from "@/lib/hub";

export const dynamic = "force-dynamic";

export default function AllRunsPage() {
  const campaigns = listCampaigns();
  const runs = campaigns.flatMap((c) => c.runs);
  const videos = runs.filter((r) => r.kind === "video");
  return (
    <RunsOverview
      title="All versions"
      lead={
        <>
          Every video and image version across your campaigns. Filter by campaign or <Term k="staging">stage</Term>; open a version to review it,
          compare it or change its stage.
        </>
      }
      kpis={[
        { label: "Video", value: videos.length, href: "/video" },
        { label: "Images", value: runs.filter((r) => r.kind === "image").length, href: "/images" },
        { label: "Production", value: runs.filter((r) => r.registry?.stage === "production").length, stage: "production" },
        { label: "Not logged", value: runs.filter((r) => r.kind !== "empty" && !r.registry).length, stage: "unlogged" },
        { label: "No output yet", value: runs.filter((r) => r.kind === "empty").length, stage: "empty" },
        { label: "Campaigns", value: campaigns.length, href: "/campaigns" },
      ]}
      runs={runs}
    />
  );
}
