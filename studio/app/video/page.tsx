import { RunsOverview } from "@/components/RunsOverview";
import { Term } from "@/components/Term";
import { listRuns } from "@/lib/hub";

export const dynamic = "force-dynamic";

export default function VideoPage() {
  const runs = listRuns().filter((r) => r.kind === "video");
  const logged = runs.flatMap((r) => (r.registry ? [r.registry] : []));
  const lufs = logged.map((r) => r.metrics.integrated_lufs).filter((v): v is number => typeof v === "number");
  return (
    <RunsOverview
      title="Video"
      lead={
        <>
          Versions with a video file. <Term k="log">Logged</Term> versions show their stage and <Term k="lufs">loudness</Term>; open one that is
          not logged yet to log it. Going to production requires passing <Term k="qa">QA</Term> unless forced.
        </>
      }
      kpis={[
        { label: "Video versions", value: runs.length, all: true },
        { label: "Production", value: logged.filter((r) => r.stage === "production").length, stage: "production" },
        { label: "Staging", value: logged.filter((r) => r.stage === "staging").length, stage: "staging" },
        { label: "Archived", value: logged.filter((r) => r.stage === "archived").length, stage: "archived" },
        { label: "Not logged", value: runs.length - logged.length, stage: "unlogged" },
        { label: "Average LUFS", value: lufs.length ? (lufs.reduce((a, b) => a + b, 0) / lufs.length).toFixed(1) : "—" },
      ]}
      runs={runs}
    />
  );
}
