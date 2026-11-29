import { StarterKitBuilder } from "@/components/StarterKit";
import { listBrands, listCampaigns, listStarterKits } from "@/lib/hub";

export const dynamic = "force-dynamic";

export default async function StarterPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  // Prefill from "Edit in Starter kit" links: ?kit=<id>&<field>=<value>…
  const q = await searchParams;
  const initial = Object.fromEntries(Object.entries(q).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : [])));
  const campaigns = listCampaigns().map((c) => ({ brand: c.brand, campaign: c.campaign, nextVersion: c.nextVersion, runs: c.runs.map((r) => r.version) }));
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Starter kit</h1>
          <p className="lead">
            Pick a task type, fill in what it needs, add your own instructions, then copy the prompt to your agent. Studio rules (SOP Rule #4, brand
            assets, SFX, edit lock) are already built into each kit.
          </p>
        </div>
      </div>
      <StarterKitBuilder kits={listStarterKits()} brands={listBrands()} campaigns={campaigns} initial={initial} />
    </>
  );
}
