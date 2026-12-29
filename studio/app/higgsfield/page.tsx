import { Higgsfield } from "@/components/Higgsfield";
import { chatExposed } from "@/core/agent";
import { listCampaigns } from "@/lib/hub";

export const dynamic = "force-dynamic";

/** `?model=…&prompt=…&campaign=…` and any setting of the model fill in the form; an agent's link does that. Nothing starts by itself. */
export default async function HiggsfieldPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const asked = Object.fromEntries(Object.entries(await searchParams).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : [])));
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Higgsfield</h1>
          <p className="lead">Make AI videos and images with your own Higgsfield subscription, and keep the results as versions. You see the price before anything starts.</p>
        </div>
      </div>
      {chatExposed() ? (
        <p className="empty">Higgsfield is off because this Studio can be reached from other computers (--host).</p>
      ) : (
        <Higgsfield key={JSON.stringify(asked)} asked={asked} campaigns={listCampaigns().map((c) => `${c.brand}/${c.campaign}`)} />
      )}
    </>
  );
}
