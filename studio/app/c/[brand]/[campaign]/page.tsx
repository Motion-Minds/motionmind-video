import Link from "next/link";
import { notFound } from "next/navigation";
import { AskAgent } from "@/components/AskAgent";
import { EditForm, RenderForm, TrackForm, UntrackForm } from "@/components/ActionForms";
import { AutologNotice } from "@/components/AutologStatus";
import { ContinueIn } from "@/components/ContinueIn";
import { CopyPromptButton } from "@/components/CopyPrompt";
import { Markdown } from "@/components/Markdown";
import { Term } from "@/components/Term";
import { ProjectUsage } from "@/components/ProjectUsage";
import { RunsGallery } from "@/components/RunsGallery";
import { reviewNotes } from "@/lib/prompts";
import { toCard } from "@/lib/cards";
import { categoryLabel } from "@/lib/categories";
import { autologStatus, stamp } from "@/core/store";
import { renderKey, renderStartedAt } from "@/lib/renders";
import { continueProps } from "@/lib/continue-props";
import { campaignPrompt } from "@/lib/agent-prompts";
import { aspectOf, campaignCategories, getCampaign, listBrands, mediaUrl, readText, store } from "@/lib/hub";

export const dynamic = "force-dynamic";

export default async function CampaignPage({ params }: { params: Promise<{ brand: string; campaign: string }> }) {
  const { brand, campaign } = await params;
  const c = getCampaign(brand, campaign);
  if (!c) notFound();
  const latest = c.runs.find((r) => r.kind !== "empty") ?? null;

  const goOn = continueProps({
    // Of a tracked project the original is what gets changed, not the copies here.
    campaign: `${brand}/${campaign}`, path: c.tracked?.dir ?? store.path(c.dir), title: latest?.registry?.title,
    about: [["Versions so far", c.runs.length], ["Latest version", latest?.version], ["Format", latest && aspectOf(latest)], ["Concept", latest?.registry?.params.concept_name], ["Hook", latest?.registry?.params.hook_copy], ["CTA", latest?.registry?.params.cta_copy]],
    breakdown: latest && readText(latest.breakdown), notes: latest ? reviewNotes(latest.review) : "",
  });

  return (
    <>
      <div className="crumbs">
        <Link href="/campaigns">Campaigns</Link> / {brand}
      </div>
      <div className="page-head">
        <div>
          <h1>{campaign}</h1>
          <p className="lead mono small">{c.dir}/</p>
        </div>
        <div className="inline-form">
          {campaignCategories(c).map((id) => (
            <span key={id} className="pill">
              {categoryLabel(id)}
            </span>
          ))}
          {c.planDesign && (
            <a className="btn" href={mediaUrl(c.planDesign)} target="_blank" rel="noreferrer">
              plan/design.html ↗
            </a>
          )}
          {(() => {
            const p = campaignPrompt({ brand, campaign, nextVersion: c.nextVersion, aspect: latest ? (aspectOf(latest) ?? null) : null });
            return p && <CopyPromptButton prompt={p} />;
          })()}
          {goOn && <ContinueIn {...goOn} />}
        </div>
      </div>

      <section className="panel" style={{ marginBottom: 18 }}>
        <h2>What should v{c.nextVersion} be?</h2>
        <AskAgent ask={{ kind: "next", campaign: `${brand}/${campaign}`, next: c.nextVersion, from: latest?.version ?? null }} ways={{ brand, campaign }} />
      </section>

      <div className="grid two">
        <section className="panel">
          <h2>PROGRESS.md</h2>
          {c.progress ? <Markdown source={c.progress} /> : <p className="muted">No PROGRESS.md yet (created by <code>motionmind init</code> or the agent).</p>}
        </section>
        <section className="panel">
          <h2>LOG.md (latest)</h2>
          {c.logTail.length ? <div className="log">{c.logTail.join("\n")}</div> : <p className="muted">No LOG.md yet.</p>}
        </section>
      </div>

      <ProjectUsage store={store} project={`${brand}/${campaign}`} />

      <section className="panel section">
        {c.tracked ? (
          <>
            <h2>Tracked project</h2>
            <p className="muted small" style={{ marginBottom: 14 }}>
              <code>{c.tracked.dir}</code> · {c.tracked.engine === "hyperframes" ? "HyperFrames project" : ".mp4 export folder"} ·{" "}
              {Date.parse(c.tracked.since) === 0 ? "including renders made before tracking" : `tracked since ${stamp(new Date(c.tracked.since))}`}.
            </p>
            <AutologNotice initial={{ ...autologStatus(store), tracked: store.readConfig().tracked.length }} />
            <div className="inline-form" style={{ alignItems: "flex-start" }}>
              {c.tracked.engine === "hyperframes" && <EditForm brand={brand} campaign={campaign} version="" editing={c.editing} />}
              {c.tracked.engine === "hyperframes" && <RenderForm brand={brand} campaign={campaign} version="" runningSince={renderStartedAt(renderKey(brand, campaign, ""))} />}
              <UntrackForm brand={brand} campaign={campaign} dir={c.tracked.dir} />
            </div>
          </>
        ) : (
          <details>
            <summary>Track a folder you work in</summary>
            <p className="muted small" style={{ margin: "12px 0 14px" }}>
              Point this campaign at a HyperFrames project or an export folder; every new render there becomes a version here automatically (<Term k="autolog">autolog</Term>).
            </p>
            <TrackForm brands={listBrands()} campaigns={[campaign]} brand={brand} campaign={campaign} />
          </details>
        )}
      </section>

      <section className="panel section">
        <details>
          <summary>TASTE.md — campaign style memory</summary>
          {c.taste ? <Markdown source={c.taste} /> : <p className="muted">No TASTE.md yet.</p>}
        </details>
      </section>

      <section className="section">
        <h2>Versions</h2>
        {c.runs.length ? <RunsGallery runs={c.runs.map(toCard)} /> : <div className="empty">No versions yet.</div>}
      </section>
    </>
  );
}
