import { RunsOverview } from "@/components/RunsOverview";
import { Term } from "@/components/Term";
import { listRuns } from "@/lib/hub";

export const dynamic = "force-dynamic";

export default function ImagesPage() {
  const runs = listRuns().filter((r) => r.kind === "image");
  return (
    <RunsOverview
      title="Images"
      lead={
        <>
          Static deliverables: carousels, covers, thumbnails. <Term k="log">Log</Term> a set from its version page to give it a stage like a video;
          handoff notes live in <code>DELIVERY.md</code>.
        </>
      }
      kpis={[
        { label: "Deliverables", value: runs.length, all: true },
        { label: "Production", value: runs.filter((r) => r.registry?.stage === "production").length, stage: "production" },
        { label: "Not logged", value: runs.filter((r) => !r.registry).length, stage: "unlogged" },
        { label: "Campaigns", value: new Set(runs.map((r) => `${r.brand}/${r.campaign}`)).size, href: "/campaigns?category=image" },
        { label: "Image files", value: runs.reduce((n, r) => n + r.images.length, 0) },
        { label: ".zip bundles", value: runs.reduce((n, r) => n + r.files.filter((f) => f.endsWith(".zip")).length, 0) },
      ]}
      runs={runs}
    />
  );
}
