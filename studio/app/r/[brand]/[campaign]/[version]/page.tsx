import Link from "next/link";
import { notFound } from "next/navigation";
import { AskAgent } from "@/components/AskAgent";
import { EditForm, LogForm, LogImagesForm, PromoteForm, RenderForm } from "@/components/ActionForms";
import { Markdown } from "@/components/Markdown";
import { ContinueIn } from "@/components/ContinueIn";
import { CopyPrompt } from "@/components/CopyPrompt";
import { ReviewPanel } from "@/components/ReviewPanel";
import { SafeZoneVideo } from "@/components/SafeZoneVideo";
import { StagePill } from "@/components/StagePill";
import { Term } from "@/components/Term";
import { GLOSSARY } from "@/lib/glossary";
import { qaIssues } from "@/core/qa";
import { readUsage, sumUsage } from "@/core/usage";
import { usageLine } from "@/lib/usage";
import { CATEGORIES } from "@/lib/categories";
import { continueProps } from "@/lib/continue-props";
import { versionPrompts } from "@/lib/agent-prompts";
import { reviewNotes, type Ask } from "@/lib/prompts";
import { originallyMade } from "@/core/archive";
import { stamp } from "@/core/store";
import { aspectOf, getCampaign, getRun, mediaUrl, readText, store } from "@/lib/hub";
import { renderKey, renderStartedAt } from "@/lib/renders";

export const dynamic = "force-dynamic";

export default async function RunPage({ params }: { params: Promise<{ brand: string; campaign: string; version: string }> }) {
  const { brand, campaign, version } = await params;
  const run = getRun(brand, campaign, version);
  if (!run) notFound();
  const reg = run.registry;
  const m = reg?.metrics;
  const isImages = reg?.params.engine === "image";
  const aspect = aspectOf(run);
  const category = CATEGORIES.find((c) => c.id === run.kind) ?? null;
  const breakdown = readText(run.breakdown);
  const docs = run.docs.map((d) => ({ path: d, text: readText(d) ?? "" }));
  const used = readUsage(store).filter((e) => e.versions.includes(`${brand}/${campaign}/${version}`));
  const shared = used.some((e) => e.versions.length > 1);
  const facts: [React.ReactNode, React.ReactNode][] = reg
    ? [
        ["ID", <span className="mono">{reg.run_id}</span>],
        ["Engine", reg.params.skill_engine],
        ["Resolution", m?.width ? (isImages ? `${m.images} image${m.images === 1 ? "" : "s"} · ${m.width}×${m.height} (${reg.params.aspect}${reg.params.mixed_sizes ? ", mixed sizes" : ""})` : `${m.width}×${m.height} (${aspect}) · ${m.fps} fps · ${m.duration_s} s`) : "—"],
        ["Size", m?.size_mb != null ? `${m.size_mb} MB` : "—"],
        [<Term key="l" k="lufs">Loudness</Term>, isImages ? null : m?.has_audio ? `${m.integrated_lufs} LUFS · TP ${m.true_peak_dbfs} dBFS` : "no audio"],
        ["Model", reg.params.model],
        ["Prompt", reg.params.prompt ? <span style={{ whiteSpace: "pre-wrap" }}>{reg.params.prompt}</span> : null],
        ["Seed", reg.params.seed != null ? <span className="mono">{reg.params.seed}</span> : null],
        ["Cost", reg.params.cost_usd != null ? `$${reg.params.cost_usd}` : null],
        ["Credits", reg.params.credits],
        ["Tokens", reg.params.tokens?.toLocaleString("en")],
        ...[["Claude Code", "claude"], ["Codex", "codex"]].map(([label, id]): [string, React.ReactNode] => {
          const mine = used.filter((e) => e.agent === id);
          return [label, mine.length ? <Link href="/usage">{usageLine(sumUsage(mine))}</Link> : null];
        }),
        ["", shared ? <span className="small">Includes messages that made more than one version.</span> : null],
        ["Concept", reg.params.concept_name],
        ["Hook", reg.params.hook_copy],
        ["CTA", reg.params.cta_copy],
        [<Term key="s" k="safeArea">Safe area</Term>, reg.params.safe_area],
        ["Color logic", reg.params.color_logic],
        ["Font", Array.isArray(reg.params.fonts) ? reg.params.fonts.join(", ") : reg.params.fonts],
        ["Source", reg.source && reg.source.kind !== "hub" ? <span className="mono small">{reg.source.file ?? reg.source.dir ? `${reg.source.kind} · ${reg.source.file ?? reg.source.dir}` : "added in the Studio"}</span> : null],
        ["Composition", typeof reg.params.composition === "string" ? `${reg.params.composition}${reg.params.scenes ? ` · ${reg.params.scenes} scenes` : ""}` : null],
        ["Variables", reg.params.variables ? <span className="mono small">{JSON.stringify(reg.params.variables)}</span> : null],
        ["Made", originallyMade(reg) ? stamp(new Date(originallyMade(reg)!)) : null],
        ["Logged", reg.created_at],
        ["SHA-256", <span className="mono small">{(reg.hashes?.mp4_sha256 ?? reg.hashes?.images_sha256)?.slice(0, 16) ?? "—"}</span>],
        ["Notes", reg.notes],
      ]
    : [];
  const qa = reg && run.mp4 ? qaIssues(reg.metrics) : [];
  const next = getCampaign(brand, campaign)?.nextVersion ?? 1;
  const prompts = run.kind === "empty" ? [] : versionPrompts({ brand, campaign, version, aspect: aspect ?? null, review: run.review, nextVersion: next });
  const notes = reviewNotes(run.review);
  // An empty version can only be built when it has a project; one with output is where the next version starts.
  const project = `${brand}/${campaign}`;
  const ask: Ask | null = run.kind !== "empty" ? { kind: "next", campaign: project, next, from: version } : run.hyperframes ? { kind: "build", campaign: project, version } : null;

  const goOn = continueProps({
    campaign: project, version, path: store.path(run.dir), title: reg?.title, breakdown, notes,
    about: [["Format", aspect], ["Length", m?.duration_s ? `${m.duration_s} s` : null], ["Images", isImages ? m?.images : null], ["Stage", reg?.stage], ["Concept", reg?.params.concept_name], ["Hook", reg?.params.hook_copy], ["CTA", reg?.params.cta_copy], ["Made with", reg?.params.model], ["Prompt", reg?.params.prompt], ["Notes", reg?.notes]],
  });

  return (
    <>
      <div className="crumbs">
        {category ? <Link href={category.href}>{category.label}</Link> : <Link href="/">All versions</Link>} /{" "}
        <Link href={`/c/${brand}/${campaign}`}>{brand}/{campaign}</Link> / {version}
      </div>
      <div className="page-head">
        <div>
          <h1>{reg?.title ?? version}</h1>
          <p className="lead mono small">{run.dir}/</p>
        </div>
        <div className="inline-form">
          {run.kind === "image" && <span className="pill">image</span>}
          {(run.kind !== "image" || reg) && <StagePill stage={reg?.stage ?? null} />}
          {reg && run.mp4 && (qa.length ? <span className="pill pill-bad" title={GLOSSARY.qa}>QA ✗</span> : <span className="pill pill-ok" title={GLOSSARY.qa}>QA ✓</span>)}
          {run.design && (
            <a className="btn" href={mediaUrl(run.design)} target="_blank" rel="noreferrer">
              design.html ↗
            </a>
          )}
          {run.mp4 && reg && (
            <Link className="btn" href={`/compare?a=${encodeURIComponent(run.dir)}`}>
              Compare
            </Link>
          )}
          {goOn && <ContinueIn {...goOn} />}
        </div>
      </div>

      <div className={run.mp4 || run.hyperframes ? "grid two" : ""}>
        <div>
          {run.mp4 ? (
            <SafeZoneVideo id="run-video" src={mediaUrl(run.mp4)} portrait={aspect === "9:16"} />
          ) : run.images.length ? (
            <div className="slides">
              {run.images.map((img) => (
                <a key={img} href={mediaUrl(img)} target="_blank" rel="noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={mediaUrl(img)} alt={img.split("/").pop()} loading="lazy" />
                  <figcaption>{img.split("/").pop()}</figcaption>
                </a>
              ))}
            </div>
          ) : (
            <div className="empty">Nothing has been made in this version yet.</div>
          )}
          {run.kind !== "empty" && <ReviewPanel brand={brand} campaign={campaign} version={version} review={run.review} videoId={run.mp4 ? "run-video" : null} fps={m?.fps ?? null} />}
        </div>

        <div>
          {ask && (
            <section className="panel" data-tour="next-step">
              <h2>{ask.kind === "build" ? "What should this video be?" : "What should change?"}</h2>
              <AskAgent ask={ask} notes={notes ? { count: notes.split("\n").length, text: notes } : null} />
              {prompts.length > 0 && (
                <details className="how ask-more">
                  <summary className="small">Prompts for another agent</summary>
                  <div className="prompt-list">
                    {prompts.map((p) => (
                      <CopyPrompt key={p.id} prompt={p} />
                    ))}
                  </div>
                </details>
              )}
            </section>
          )}
          {run.hyperframes && (
            <section className="panel">
              <h2>HyperFrames {run.hyperframes}</h2>
              <p className="muted small" style={{ marginBottom: 14 }}>
                Edit this version visually in HyperFrames Studio (timeline, audio, variables). While it is open, agents leave this version alone; click
                &ldquo;Done editing&rdquo; when you are finished.
              </p>
              {run.editing && (
                <p className="small" style={{ marginBottom: 12 }}>
                  <span className="pill pill-live">open in HyperFrames</span> <span className="muted">since {run.editing.started_at} · port {run.editing.port}</span>
                </p>
              )}
              <EditForm brand={brand} campaign={campaign} version={version} editing={run.editing} />
              <div style={{ marginTop: 12 }}>
                <RenderForm
                  brand={brand}
                  campaign={campaign}
                  version={version}
                  runningSince={renderStartedAt(renderKey(brand, campaign, version))}
                  estimateS={m?.duration_s ?? null}
                />
              </div>
            </section>
          )}
          {reg ? (
            <section className="panel">
              <h2>Details</h2>
              <dl className="kv">
                {facts
                  .filter(([, v]) => v != null && v !== "" && v !== "—")
                  .map(([k, v], i) => (
                    <div key={i} style={{ display: "contents" }}>
                      <dt>{k}</dt>
                      <dd>{v}</dd>
                    </div>
                  ))}
                {Array.isArray(reg.params.palette) && reg.params.palette.length ? (
                  <>
                    <dt>Palette</dt>
                    <dd className="swatches">
                      {reg.params.palette.map((hex) => (
                        <span key={hex} className="swatch">
                          <i style={{ background: hex }} />
                          <span className="mono">{hex}</span>
                        </span>
                      ))}
                    </dd>
                  </>
                ) : null}
              </dl>
            </section>
          ) : null}
          {reg ? (
            <section className="panel" data-tour="stage">
              <h2>Stage</h2>
              {run.mp4 && (
                <p className="small" style={{ marginBottom: 12 }}>
                  {qa.length ? (
                    <>
                      <span className="pill pill-bad">QA ✗ {qa.length} issue{qa.length === 1 ? "" : "s"}</span>{" "}
                      <span className="muted">Promotion to production is blocked until fixed or forced.</span>
                    </>
                  ) : (
                    <>
                      <span className="pill pill-ok">QA ✓ passed</span>{" "}
                      <span className="muted">
                        <Term k="lufs">Loudness</Term> and <Term k="truePeak">true peak</Term> within target.
                      </span>
                    </>
                  )}
                </p>
              )}
              <PromoteForm runId={reg.run_id} version={version} stage={reg.stage} qaIssues={qa} />
            </section>
          ) : run.mp4 ? (
            <section className="panel">
              <h2>Not logged yet</h2>
              <p className="muted small" style={{ marginBottom: 14 }}>
                <Term k="log">Logging</Term> measures this video and gives it a stage, so it shows up in filters and Compare. It starts as{" "}
                <Term k="staging">staging</Term>; production requires passing <Term k="qa">QA</Term> unless forced.
              </p>
              <LogForm brand={brand} campaign={campaign} version={version} defaultTitle={`${campaign} — ${version}`} defaultSkill={run.hyperframes ? `hyperframes ${run.hyperframes}` : "mp4"} />
            </section>
          ) : run.kind === "image" ? (
            <section className="panel">
              <h2>Not logged yet</h2>
              <p className="muted small" style={{ marginBottom: 14 }}>
                <Term k="log">Logging</Term> records the {run.images.length} image{run.images.length === 1 ? "" : "s"} in this version (size, aspect
                ratio, file hash) so the set gets a stage like a video: staging, then production when it is the one that is posted.
              </p>
              <LogImagesForm brand={brand} campaign={campaign} version={version} defaultTitle={`${campaign} — ${version}`} />
            </section>
          ) : null}
        </div>
      </div>

      {run.sheet && (
        <section className="panel section sheet">
          <h2>
            <Term k="contactSheet">Contact sheet</Term>
          </h2>
          <a href={mediaUrl(run.sheet)} target="_blank" rel="noreferrer">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={mediaUrl(run.sheet)} alt="Contact sheet" loading="lazy" />
          </a>
        </section>
      )}

      {breakdown && (
        <section className="panel section">
          <details open>
            <summary>
              Breakdown <span className="muted small mono">{run.breakdown}</span>
            </summary>
            <Markdown source={breakdown} />
          </details>
        </section>
      )}

      {docs.map((d) => (
        <section key={d.path} className="panel section">
          <details open={run.kind === "image"}>
            <summary>{d.path.split("/").pop()}</summary>
            <Markdown source={d.text} />
          </details>
        </section>
      ))}

      {run.design && (
        <section className="panel section">
          <details>
            <summary>
              Design board <span className="muted small mono">{run.design}</span>
            </summary>
            {/* No allow-same-origin: the board's scripts run, but never as the Studio. */}
            <iframe className="design-frame" src={mediaUrl(run.design)} title="Design board" sandbox="allow-scripts" />
          </details>
        </section>
      )}

      <section className="panel section">
        <details>
          <summary>Files in this version ({run.files.length})</summary>
          <ul className="files mono">
            {run.files.map((f) => (
              <li key={f}>
                {f.endsWith("/") ? (
                  <span className="muted">{f}</span>
                ) : (
                  <a href={mediaUrl(`${run.dir}/${f}`)} target="_blank" rel="noreferrer">
                    {f}
                  </a>
                )}
              </li>
            ))}
          </ul>
        </details>
      </section>
    </>
  );
}
