import { galleryCards } from "@/lib/cards";
import { listTrash } from "@/core/tidy";
import { store, type Run } from "@/lib/hub";
import { KpiTiles, type Kpi } from "./KpiTiles";
import { RunsGallery } from "./RunsGallery";

/** Page body shared by "All runs", "Video" and "Images": heading, KPI tiles, filterable gallery. */
export function RunsOverview({ title, lead, kpis, runs }: { title: string; lead: React.ReactNode; kpis: Kpi[]; runs: Run[] }) {
  return (
    <>
      <div className="page-head">
        <div>
          <h1>{title}</h1>
          <p className="lead">{lead}</p>
        </div>
      </div>
      <KpiTiles kpis={kpis} />
      <RunsGallery runs={galleryCards(runs)} overview trash={listTrash(store).length} />
    </>
  );
}
