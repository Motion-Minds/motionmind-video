"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { editRun, importRun, initRun, logImageRun, logRun, promoteRun, renderRun, trackProject, untrackProject, type ActionState } from "@/app/actions";
import { flashing } from "./Flash";
import { versionName } from "@/core/naming";
import { QA_LUFS, QA_LUFS_TOLERANCE, QA_TRUE_PEAK_MAX } from "@/core/qa";
import type { EditLock, Stage } from "@/lib/hub";

/**
 * Success: one plain sentence, the lines that need attention, then the CLI's own output folded away. Errors: the first
 * line is the message; a long tail (e.g. a failed render's log) is folded the same way.
 */
export function Result({ state, linkLabel = "Open new version →" }: { state: ActionState; linkLabel?: string | null }) {
  if (!state) return null;
  const [first, ...rest] = state.output.split("\n");
  const headline = state.ok ? (state.summary ?? first) : first;
  const details = state.ok ? (state.summary ? state.output : rest.join("\n")) : rest.join("\n");
  return (
    <div className={`result human ${state.ok ? "ok" : "err"}`} role={state.ok ? "status" : "alert"}>
      <p className="result-head">
        {state.ok ? "✓ " : ""}
        {headline}
      </p>
      {state.notes?.map((n) => (
        <p key={n} className="result-note">
          {n}
        </p>
      ))}
      {state.ok && state.href && linkLabel && (
        <Link href={state.href} className="result-link" target={state.href.startsWith("http") ? "_blank" : undefined}>
          {linkLabel}
        </Link>
      )}
      {details.trim() && (
        <details className="result-details">
          <summary>Technical details</summary>
          <pre>{details.trim()}</pre>
        </details>
      )}
    </div>
  );
}

/** Same rule as the server (and the Starter Kit): lowercase, spaces become hyphens, anything else is dropped while typing. */
const slug = (value: string) => value.toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "");
function slugify(e: React.ChangeEvent<HTMLInputElement>) {
  const el = e.currentTarget;
  const clean = slug(el.value);
  if (clean !== el.value) el.value = clean;
}

const SLUG_TITLE = "Lowercase letters, digits and hyphens, e.g. promo-15s";

/** With `value` and `onValue` the form keeps the text itself, so an error does not clear it. */
function SlugField(props: { name: string; label: string; list: string; defaultValue?: string; value?: string; onValue?: (value: string) => void; placeholder: string }) {
  const { value, onValue } = props;
  const own = onValue ? { value, onChange: (e: React.ChangeEvent<HTMLInputElement>) => onValue(slug(e.target.value)) } : { defaultValue: props.defaultValue, onChange: slugify };
  return (
    <label className="field">
      {props.label}
      <input name={props.name} list={props.list} placeholder={props.placeholder} required pattern="[a-z0-9][a-z0-9\-]*" title={SLUG_TITLE} {...own} />
    </label>
  );
}

/** Primary submit with the CLI equivalent beside it, for people who script the same step. */
function Submit({ pending, label, pendingLabel, cli }: { pending: boolean; label: string; pendingLabel: string; cli: string }) {
  return (
    <div className="inline-form">
      <button className="btn primary" disabled={pending}>
        {pending ? pendingLabel : label}
      </button>
      <span className="cli-hint">
        CLI: <code>{cli}</code>
      </span>
    </div>
  );
}

/** Campaigns that exist, as `<brand>/<campaign>`, with the number their next version gets. */
export type NextVersions = Record<string, number>;

interface NewVersionProps {
  brands: string[];
  campaigns: string[];
  brand?: string;
  campaign?: string;
  next: NextVersions;
}

/** Where a new version goes. People name it; the number is added for them, so two versions never share one. */
function RunFields({ idSuffix, ...props }: NewVersionProps & { idSuffix: string }) {
  const [brand, setBrand] = useState(props.brand ?? "");
  const [campaign, setCampaign] = useState(props.campaign ?? "");
  const [name, setName] = useState("");
  const number = props.next[`${brand}/${campaign}`];
  return (
    <>
      <div className="form-row">
        <SlugField name="brand" label="Brand" list={`brands-${idSuffix}`} value={brand} onValue={setBrand} placeholder="my-cafe" />
        <SlugField name="campaign" label="Campaign" list={`campaigns-${idSuffix}`} value={campaign} onValue={setCampaign} placeholder="opening-promo" />
        <label className="field">
          Version name (optional)
          <input name="name" value={name} onChange={(e) => setName(slug(e.target.value))} placeholder="first-cut" />
        </label>
      </div>
      <p className="field-hint" aria-live="polite">
        {brand && campaign ? (
          <>
            {number ? "Next version of" : "First version of a new campaign,"}{" "}
            <b>
              {brand}/{campaign}
            </b>
            : <code>{versionName(number ?? 1, name)}</code>
          </>
        ) : (
          "A campaign holds all versions of one video. The version number is added for you."
        )}
      </p>
      <datalist id={`brands-${idSuffix}`}>{props.brands.map((b) => <option key={b} value={b} />)}</datalist>
      <datalist id={`campaigns-${idSuffix}`}>{props.campaigns.map((c) => <option key={c} value={c} />)}</datalist>
    </>
  );
}

/** Goes to the version a form just made: that page is where the work continues. */
function useOpenResult(state: ActionState) {
  const router = useRouter();
  useEffect(() => {
    if (state?.ok && state.href) router.push(state.href);
  }, [state, router]);
}

function RunTarget({ brand, campaign, version }: { brand: string; campaign: string; version: string }) {
  return (
    <>
      <input type="hidden" name="brand" value={brand} />
      <input type="hidden" name="campaign" value={campaign} />
      <input type="hidden" name="version" value={version} />
    </>
  );
}

/** Open/close HyperFrames Studio for a run, or for the campaign's tracked project when `version` is empty. Locked for agents while open. */
export function EditForm(props: { brand: string; campaign: string; version: string; editing: EditLock | null }) {
  const [state, action, pending] = useActionState(editRun, null);
  useEffect(() => {
    if (state?.ok && state.href) window.open(state.href, "_blank", "noopener");
  }, [state]);
  return (
    <form action={action} className="form">
      <RunTarget {...props} />
      <div className="inline-form">
        {props.editing ? (
          <>
            <a className="btn primary" href={props.editing.url} target="_blank" rel="noreferrer">
              Open HyperFrames Studio ↗
            </a>
            <button className="btn" name="op" value="stop" disabled={pending}>
              {pending ? "Closing…" : "Done editing"}
            </button>
          </>
        ) : (
          <button className="btn" name="op" value="start" disabled={pending}>
            {pending ? "Opening…" : "Edit in HyperFrames"}
          </button>
        )}
      </div>
      <Result state={state} linkLabel={null} />
    </form>
  );
}

/** Render a run's src/ (version given) or the tracked project (version empty; the render is logged as a new run). */
const clock = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/**
 * `runningSince` comes from the server: a render this Studio is already running for the target (e.g. after a reload).
 * `estimateS` is the video length, the usual ballpark for a HyperFrames render; there is no real percentage to show.
 */
export function RenderForm(props: { brand: string; campaign: string; version: string; runningSince?: number | null; estimateS?: number | null }) {
  const { brand, campaign, version } = props;
  const router = useRouter();
  const [state, action, pending] = useActionState(renderRun, null);
  const [startedHere, setStartedHere] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [cancel, setCancel] = useState<"idle" | "sending" | string>("idle");
  const since = pending ? startedHere : (props.runningSince ?? null);

  useEffect(() => {
    if (since == null) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [since]);
  // Started before this page loaded: the result arrives on the server only, so refresh until it is gone.
  useEffect(() => {
    if (pending || props.runningSince == null) return;
    const id = setInterval(() => router.refresh(), 5000);
    return () => clearInterval(id);
  }, [pending, props.runningSince, router]);

  const stop = async () => {
    setCancel("sending");
    const res = await fetch("/api/render/cancel", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ brand, campaign, version }) }).catch(() => null);
    const body = (await res?.json().catch(() => null)) as { ok?: boolean; message?: string } | null;
    if (body?.ok) {
      setCancel("idle");
      if (!pending) router.refresh();
    } else setCancel(body?.message ?? "Could not reach the Studio to cancel.");
  };

  const elapsed = since == null ? 0 : now - since;
  const estimateMs = props.estimateS ? props.estimateS * 1000 : null;
  return (
    <form action={action} onSubmit={() => (setStartedHere(Date.now()), setCancel("idle"))} className="form">
      <RunTarget {...props} />
      {since == null ? (
        <div>
          <button className="btn">{version ? "Render video.mp4 + contact sheet" : "Render & log as a new version"}</button>
        </div>
      ) : (
        <div className="render-status" role="status" aria-live="polite">
          <div className="render-line">
            <span className="spinner" aria-hidden />
            <b>Rendering…</b>
            <span className="mono small">{clock(elapsed)}</span>
            <span className="muted small">
              {estimateMs
                ? elapsed < estimateMs
                  ? `usually about ${clock(estimateMs)} for this ${props.estimateS} s video`
                  : "taking longer than usual; still working"
                : "usually about as long as the video itself"}
            </span>
            <button type="button" className="btn" onClick={stop} disabled={cancel === "sending"}>
              {cancel === "sending" ? "Cancelling…" : "Cancel render"}
            </button>
          </div>
          {estimateMs && (
            <div className="render-bar" aria-hidden>
              <i style={{ width: `${Math.min(95, (elapsed / estimateMs) * 100)}%` }} />
            </div>
          )}
          <span className="muted small">You can leave this page; the render keeps going and this page updates when it is done.</span>
          {cancel !== "idle" && cancel !== "sending" && <div className="result err">{cancel}</div>}
        </div>
      )}
      {!pending && <Result state={state} />}
    </form>
  );
}

export function ImportForm(props: NewVersionProps) {
  const [state, action, pending] = useActionState(importRun, null);
  const [source, setSource] = useState("");
  useOpenResult(state);
  return (
    <form action={action} className="form">
      <label className="field">
        HyperFrames project folder (contains index.html)
        <input name="source" value={source} onChange={(e) => setSource(e.target.value)} placeholder="~/Movies/HyperFrames/my-video" required />
      </label>
      <RunFields {...props} idSuffix="import" />
      <Submit pending={pending} label="Copy it in" pendingLabel="Copying…" cli="motionmind import" />
      <Result state={state} />
    </form>
  );
}

/** Track an external project folder: every new render (HyperFrames renders/ or any .mp4 export) becomes a run. */
export function TrackForm(props: { brands: string[]; campaigns: string[]; brand?: string; campaign?: string }) {
  const [state, action, pending] = useActionState(flashing(trackProject, "Open campaign →"), null);
  return (
    <form action={action} className="form">
      <label className="field">
        Project folder (a HyperFrames project, or an .mp4 export folder from another editor)
        <input name="dir" placeholder="~/Movies/HyperFrames/my-video" required />
      </label>
      <div className="form-row">
        <SlugField name="brand" label="Brand" list="brands-track" defaultValue={props.brand} placeholder="demo" />
        <SlugField name="campaign" label="Campaign" list="campaigns-track" defaultValue={props.campaign} placeholder="promo-15s" />
      </div>
      <p className="field-hint">Lowercase letters, digits and hyphens.</p>
      <datalist id="brands-track">{props.brands.map((b) => <option key={b} value={b} />)}</datalist>
      <datalist id="campaigns-track">{props.campaigns.map((c) => <option key={c} value={c} />)}</datalist>
      <label className="skill-opt" style={{ maxWidth: 520 }}>
        <input type="checkbox" name="backfill" />
        <span>
          <b>Also log existing renders</b>
          Without this, only renders made from now on are logged.
        </span>
      </label>
      <Submit pending={pending} label="Start tracking this folder" pendingLabel="Saving…" cli="motionmind track" />
      {/* Success shows as a toast: on a campaign page this form is replaced by the tracked project. */}
      <Result state={state?.ok ? null : state} />
    </form>
  );
}

/** Stopping is easy to do by accident and silently ends autolog, so it asks once, inline, before it happens. */
export function UntrackForm({ brand, campaign, dir }: { brand: string; campaign: string; dir: string }) {
  const [state, action, pending] = useActionState(flashing(untrackProject), null);
  const [asking, setAsking] = useState(false);
  return (
    <form action={action} className="form">
      <input type="hidden" name="brand" value={brand} />
      <input type="hidden" name="campaign" value={campaign} />
      {asking ? (
        <div className="confirm" role="alertdialog" aria-label="Stop tracking this folder?">
          <span>
            <b>Stop tracking this folder?</b> Versions already logged stay. New renders in <code>{dir}</code> are no longer added until you track it
            again.
          </span>
          <div className="inline-form">
            <button className="btn" disabled={pending}>
              {pending ? "Saving…" : "Yes, stop tracking"}
            </button>
            <button type="button" className="btn" onClick={() => setAsking(false)} disabled={pending} autoFocus>
              Keep tracking
            </button>
          </div>
        </div>
      ) : (
        <div>
          <button type="button" className="btn" onClick={() => setAsking(true)}>
            Stop tracking
          </button>
        </div>
      )}
      <Result state={state?.ok ? null : state} />
    </form>
  );
}

function ForceQa({ label }: { label: string }) {
  return (
    <label className="skill-opt" style={{ maxWidth: 520 }}>
      <input type="checkbox" name="force" />
      <span>
        <b>{label}</b>
        Production requires {QA_LUFS} ±{QA_LUFS_TOLERANCE} LUFS and true peak ≤ {QA_TRUE_PEAK_MAX} dBFS.
      </span>
    </label>
  );
}

/** Stages in lifecycle order, the same in every stage picker. */
const STAGE_OPTIONS: Stage[] = ["staging", "production", "archived"];

/** Moving to archived, or out of production, changes what counts as live: those ask once before saving. */
function stageWarning(from: Stage, to: Stage, label: string): string | null {
  if (to === from) return null;
  if (to === "archived") return `Archive ${label}? It is kept for reference, but its video is frozen: changing it means making a new version.`;
  if (from === "production") return `Take ${label} out of production? It is the version marked as live; it moves to ${to}.`;
  return null;
}

export function PromoteForm({ runId, version, stage, qaIssues }: { runId: string; version: string; stage: Stage; qaIssues: string[] }) {
  const [state, action, pending] = useActionState(promoteRun, null);
  const [to, setTo] = useState<Stage>(stage);
  const [asking, setAsking] = useState(false);
  const warning = stageWarning(stage, to, version);
  useEffect(() => {
    setTo(stage);
    setAsking(false);
  }, [stage]);
  return (
    <form action={action} className="form">
      <input type="hidden" name="run_id" value={runId} />
      <div className="inline-form">
        <select name="stage" value={to} onChange={(e) => (setTo(e.target.value as Stage), setAsking(false))} aria-label="Stage">
          {STAGE_OPTIONS.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        {warning ? (
          <button type="button" className="btn" disabled={pending || asking} onClick={() => setAsking(true)}>
            Change stage
          </button>
        ) : (
          <button className="btn" disabled={pending || to === stage}>
            {pending ? "Saving…" : "Change stage"}
          </button>
        )}
      </div>
      {asking && warning && (
        <div className="confirm" role="alertdialog" aria-label={warning}>
          <span>
            <b>{warning.split("?")[0]}?</b>
            {warning.split("?").slice(1).join("?")}
          </span>
          <div className="inline-form">
            <button className="btn" disabled={pending}>
              {pending ? "Saving…" : `Yes, move to ${to}`}
            </button>
            <button type="button" className="btn" onClick={() => setAsking(false)} disabled={pending} autoFocus>
              Cancel
            </button>
          </div>
        </div>
      )}
      {qaIssues.length > 0 && (
        <>
          <div className="run-meta">
            {qaIssues.map((issue) => (
              <span key={issue} className="pill pill-bad">
                {issue}
              </span>
            ))}
          </div>
          <ForceQa label="Promote to production despite QA issues" />
        </>
      )}
      <Result state={state} linkLabel={null} />
    </form>
  );
}

/** Optional: how an AI-generated file was made. Blank fields are not recorded. */
function GenerationFields() {
  return (
    <details className="how">
      <summary>AI generation (optional)</summary>
      <div className="form">
        <div className="form-row">
          <label className="field">
            Model
            <input name="model" placeholder="e.g. veo-3" />
          </label>
          <label className="field">
            Seed
            <input name="seed" inputMode="numeric" pattern="-?[0-9]+" title="A whole number" />
          </label>
          <label className="field">
            Cost (US$)
            <input name="cost" inputMode="decimal" pattern="[0-9]*\.?[0-9]+" title="US dollars, e.g. 0.35" placeholder="e.g. 0.35" />
          </label>
          <label className="field">
            Credits
            <input name="credits" inputMode="decimal" pattern="[0-9]*\.?[0-9]+" title="Credits of the service, e.g. 35" />
          </label>
          <label className="field">
            Tokens
            <input name="tokens" inputMode="numeric" pattern="[0-9]+" title="A whole number" />
          </label>
        </div>
        <label className="field">
          Prompt
          <textarea name="prompt" rows={4} />
        </label>
      </div>
    </details>
  );
}

export function LogForm(props: { brand: string; campaign: string; version: string; defaultTitle: string; defaultSkill: string }) {
  const [state, action, pending] = useActionState(flashing(logRun), null);
  const [stage, setStage] = useState("staging");
  return (
    <form action={action} className="form">
      {(["brand", "campaign", "version"] as const).map((k) => (
        <input key={k} type="hidden" name={k} value={props[k]} />
      ))}
      <div className="form-row">
        <label className="field">
          Title
          <input name="title" defaultValue={props.defaultTitle} required />
        </label>
        <label className="field">
          Stage
          <select name="stage" value={stage} onChange={(e) => setStage(e.target.value)}>
            {STAGE_OPTIONS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Skill / engine
          <input name="skill" defaultValue={props.defaultSkill} />
        </label>
      </div>
      <div className="form-row">
        <label className="field">
          Concept
          <input name="concept" />
        </label>
        <label className="field">
          Hook (0–3 s)
          <input name="hook" />
        </label>
        <label className="field">
          CTA
          <input name="cta" />
        </label>
      </div>
      <label className="field">
        Notes
        <input name="notes" />
      </label>
      <GenerationFields />
      {stage === "production" && <ForceQa label="Log as production even if QA fails" />}
      <Submit pending={pending} label="Log this version" pendingLabel="Measuring & logging…" cli="motionmind log" />
      <Result state={state?.ok ? null : state} />
    </form>
  );
}

export function LogImagesForm(props: { brand: string; campaign: string; version: string; defaultTitle: string }) {
  const [state, action, pending] = useActionState(flashing(logImageRun), null);
  return (
    <form action={action} className="form">
      {(["brand", "campaign", "version"] as const).map((k) => (
        <input key={k} type="hidden" name={k} value={props[k]} />
      ))}
      <div className="form-row">
        <label className="field">
          Title
          <input name="title" defaultValue={props.defaultTitle} required />
        </label>
        <label className="field">
          Stage
          <select name="stage" defaultValue="staging">
            {STAGE_OPTIONS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="form-row">
        <label className="field">
          Concept
          <input name="concept" />
        </label>
        <label className="field">
          Hook (first slide)
          <input name="hook" />
        </label>
        <label className="field">
          CTA
          <input name="cta" />
        </label>
      </div>
      <label className="field">
        Notes
        <input name="notes" />
      </label>
      <GenerationFields />
      <Submit pending={pending} label="Log these images" pendingLabel="Logging…" cli="motionmind log" />
      <Result state={state?.ok ? null : state} />
    </form>
  );
}

export function InitForm({ resolution: initial = "portrait", ...props }: NewVersionProps & { resolution?: string }) {
  const [state, action, pending] = useActionState(initRun, null);
  const [resolution, setResolution] = useState(initial);
  useOpenResult(state);
  return (
    <form action={action} className="form">
      <RunFields {...props} idSuffix="init" />
      <label className="field" style={{ maxWidth: 320 }}>
        Format
        <select name="resolution" value={resolution} onChange={(e) => setResolution(e.target.value)}>
          <option value="portrait">Portrait 9:16 (1080×1920)</option>
          <option value="landscape">Landscape 16:9 (1920×1080)</option>
          <option value="square">Square 1:1 (1080×1080)</option>
        </select>
      </label>
      <Submit pending={pending} label="Create empty project" pendingLabel="Creating…" cli="motionmind init" />
      <Result state={state} />
    </form>
  );
}
