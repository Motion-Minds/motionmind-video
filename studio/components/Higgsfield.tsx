"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { HfAccount, HfJob, HfModelName } from "@/core/higgsfield";
import { fieldsOf, initialValues, missingFields, START_IMAGE, type HfModel, type HfValues } from "@/core/higgsfield-form";
import { Command } from "./Command";

const API = "/api/higgsfield";
/** Shown first: the rest of the list is long and full of special tools. */
const SUGGESTED = ["seedance_2_6", "seedance_2_5", "kling3_0", "veo3_1", "gpt_image_2_5", "nano_banana_3", "nano_banana_pro"];
const POLL_MS = 6000;

async function call<T>(query: string, body?: unknown): Promise<T> {
  const res = await fetch(API + query, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : { cache: "no-store" }).catch(() => null);
  if (!res) throw new Error("The Studio does not answer. Is motionmind ui still running?");
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.message ?? "Something went wrong; the full error is in the terminal running motionmind ui.");
  return data as T;
}
const messageOf = (err: unknown) => (err instanceof Error ? err.message : String(err));

export function Higgsfield({ asked, campaigns }: { asked: HfValues; campaigns: string[] }) {
  const [account, setAccount] = useState<HfAccount | null>(null);
  const [problem, setProblem] = useState("");

  const look = useCallback(() => {
    setProblem("");
    call<HfAccount>("").then(setAccount, (err) => setProblem(messageOf(err)));
  }, []);
  useEffect(look, [look]);
  const ready = account?.state === "ready";
  // Coming back from the terminal, where signing in happens.
  useEffect(() => {
    if (ready) return;
    window.addEventListener("focus", look);
    return () => window.removeEventListener("focus", look);
  }, [ready, look]);

  if (problem) return <Notice text={problem} retry={look} />;
  if (!account) return <p className="empty">Connecting to Higgsfield…</p>;
  if (account.state !== "ready") return <Connect account={account} retry={look} />;
  return <Workbench account={account} refresh={look} asked={asked} campaigns={campaigns} />;
}

function Notice({ text, retry }: { text: string; retry: () => void }) {
  return (
    <section className="panel form">
      <p className="result human err" role="alert">{text}</p>
      <div>
        <button type="button" className="btn" onClick={retry}>Try again</button>
      </div>
    </section>
  );
}

function Connect({ account, retry }: { account: Exclude<HfAccount, { state: "ready" }>; retry: () => void }) {
  if (account.state === "error") return <Notice text={account.message} retry={retry} />;
  return (
    <section className="panel form">
      <h2>{account.state === "workspace" ? "Choose who pays" : "Connect Higgsfield"}</h2>
      {account.state === "missing" && (
        <>
          <p className="muted">Install Higgsfield&rsquo;s own command-line program, then sign in. Run both in a terminal; no API key is needed.</p>
          <Command text="npm install -g @higgsfield/cli" />
          <Command text="higgsfield auth login" />
        </>
      )}
      {account.state === "signed-out" && (
        <>
          <p className="muted">Run this in a terminal and sign in with the account that has your subscription.</p>
          <Command text="higgsfield auth login" />
        </>
      )}
      {account.state === "workspace" && (
        <>
          <p className="muted">You are signed in. Pick the Higgsfield workspace whose credits are used, in a terminal:</p>
          {account.workspaces.map((w) => (
            <div key={w.id} className="form">
              <b>{w.name}</b>
              <Command text={`higgsfield workspace set ${w.id}`} />
            </div>
          ))}
        </>
      )}
      <div className="inline-form">
        <button type="button" className="btn" onClick={retry}>Check again</button>
        <span className="muted small">This page also looks again when you come back to it.</span>
      </div>
    </section>
  );
}

function Workbench({ account, refresh, asked, campaigns }: { account: Extract<HfAccount, { state: "ready" }>; refresh: () => void; asked: HfValues; campaigns: string[] }) {
  const [models, setModels] = useState<HfModelName[]>([]);
  const [modelId, setModelId] = useState(asked.model ?? SUGGESTED[0]);
  const [model, setModel] = useState<HfModel | null>(null);
  const [values, setValues] = useState<HfValues>(asked);
  const [campaign, setCampaign] = useState(asked.campaign ?? "");
  const [credits, setCredits] = useState<number | null>(null);
  const [busy, setBusy] = useState<"" | "price" | "generate">("");
  const [problem, setProblem] = useState("");
  const [note, setNote] = useState("");
  const [jobs, setJobs] = useState<HfJob[] | null>(null);
  const [saving, setSaving] = useState<string[]>([]);
  /** Started here: saved by themselves when they are done, into the campaign chosen then. */
  const [waiting, setWaiting] = useState<Record<string, string>>({});
  const form = useRef<HTMLFormElement>(null);
  const router = useRouter();

  useEffect(() => {
    call<HfModelName[]>("?models").then(setModels, (err) => setProblem(messageOf(err)));
  }, []);

  // What was typed carries over to another model, where it fits.
  const typed = useRef(values);
  typed.current = values;
  useEffect(() => {
    let stale = false;
    setModel(null);
    setCredits(null);
    setProblem("");
    call<HfModel>(`?model=${encodeURIComponent(modelId)}`).then(
      (m) => {
        if (stale) return;
        setModel(m);
        setValues(initialValues(m, typed.current));
      },
      (err) => !stale && setProblem(messageOf(err)),
    );
    return () => {
      stale = true;
    };
  }, [modelId]);

  const loadJobs = useCallback(() => call<HfJob[]>("?jobs").then(setJobs, (err) => setProblem(messageOf(err))), []);
  useEffect(() => void loadJobs(), [loadJobs]);

  const save = useCallback(
    async (id: string, to: string) => {
      setSaving((s) => [...s, id]);
      setProblem("");
      try {
        await call("", { action: "save", job: id, campaign: to });
        router.refresh(); // the counts in the sidebar
      } catch (err) {
        setProblem(messageOf(err));
      }
      await loadJobs();
      setSaving((s) => s.filter((x) => x !== id));
    },
    [loadJobs, router],
  );

  const active = Object.keys(waiting).length > 0 || Boolean(jobs?.some((j) => j.running));
  useEffect(() => {
    if (!active) return;
    const id = setInterval(loadJobs, POLL_MS);
    return () => clearInterval(id);
  }, [active, loadJobs]);
  useEffect(() => {
    const done = (jobs ?? []).filter((j) => Object.hasOwn(waiting, j.id) && !j.running);
    if (!done.length) return;
    setWaiting((w) => Object.fromEntries(Object.entries(w).filter(([id]) => !done.some((j) => j.id === id))));
    refresh(); // the credits left
    for (const j of done) if (waiting[j.id] && j.kind && !j.href) void save(j.id, waiting[j.id]);
  }, [jobs, waiting, save, refresh]);

  const set = (name: string, value: string) => {
    setValues((v) => ({ ...v, [name]: value }));
    setCredits(null);
    setNote("");
  };
  const fields = useMemo(() => (model ? fieldsOf(model) : []), [model]);
  const missing = model ? missingFields(model) : [];
  const campaignOk = /^[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9-]*$/.test(campaign);

  const run = async (what: "price" | "generate") => {
    setBusy(what);
    setProblem("");
    setNote("");
    try {
      if (what === "price") setCredits((await call<{ credits: number }>("", { action: "price", model: modelId, values })).credits);
      else {
        const { jobs: ids } = await call<{ jobs: string[] }>("", { action: "generate", model: modelId, values, credits, campaign: campaignOk ? campaign : "" });
        setCredits(null);
        setWaiting((w) => ({ ...w, ...Object.fromEntries(ids.map((id) => [id, campaignOk ? campaign : ""])) }));
        setNote(ids.length && campaignOk ? `Started. It is saved in ${campaign} when it is done, as long as this page stays open.` : "Started. It appears below; save it when it is done.");
        await loadJobs();
      }
    } catch (err) {
      setCredits(null);
      setProblem(messageOf(err));
      if (what === "generate") void loadJobs();
    }
    setBusy("");
  };

  const animate = (job: HfJob) => {
    typed.current = { ...values, [START_IMAGE]: job.id };
    setValues(typed.current);
    setCredits(null);
    if (model?.type === "video") setValues(initialValues(model, typed.current));
    else setModelId(SUGGESTED[0]);
    form.current?.scrollIntoView({ behavior: "smooth" });
  };

  const known = new Map(models.map((m) => [m.job_type, m]));
  const group = (label: string, list: HfModelName[]) => (
    <optgroup label={label}>
      {list.map((m) => (
        <option key={m.job_type} value={m.job_type}>{m.display_name}</option>
      ))}
    </optgroup>
  );
  const first = SUGGESTED.flatMap((id) => known.get(id) ?? []);
  const rest = models.filter((m) => !SUGGESTED.includes(m.job_type));

  return (
    <>
      <section className="panel">
        <p className="hf-account">
          <b>Connected</b>
          <span className="muted">
            {account.credits ?? "?"} credits left{account.plan && ` · ${account.plan} plan`}
          </span>
        </p>
        <form
          ref={form}
          className="form"
          onSubmit={(e) => {
            e.preventDefault();
            void run(credits === null ? "price" : "generate");
          }}
        >
          <div className="form-row">
            <label className="field">
              Model
              <select value={modelId} disabled={!models.length || busy !== ""} onChange={(e) => setModelId(e.target.value)}>
                {!known.has(modelId) && <option value={modelId}>{model?.display_name ?? modelId}</option>}
                {group("Suggested", first)}
                {group("More video models", rest.filter((m) => m.type === "video"))}
                {group("More image models", rest.filter((m) => m.type === "image"))}
              </select>
            </label>
            <label className="field">
              Save results in
              <input value={campaign} list="hf-campaigns" placeholder="my-cafe/opening-promo" onChange={(e) => setCampaign(e.target.value.toLowerCase().replace(/\s+/g, "-"))} />
              <datalist id="hf-campaigns">{campaigns.map((c) => <option key={c} value={c} />)}</datalist>
            </label>
          </div>
          {!model && !problem && <p className="muted small">Loading the settings…</p>}
          {missing.length > 0 && <p className="muted">This model needs {missing.join(", ").replace(/_/g, " ")}, which cannot be given here. Use it on higgsfield.ai; the result shows up below.</p>}
          <fieldset className="form hf-fields" disabled={busy !== ""}>
            {fields.filter((f) => f.kind === "text").map((f) => (
              <label key={f.name} className="field">
                {f.label}
                <textarea rows={4} required={f.required} value={values[f.name] ?? ""} placeholder="What should be seen, how it moves, the light, the mood" onChange={(e) => set(f.name, e.target.value)} />
              </label>
            ))}
            {model && values[START_IMAGE] && (
              <p className="inline-form small">
                Starts from the image you chose.
                <button type="button" className="chip" onClick={() => set(START_IMAGE, "")}>Remove</button>
              </p>
            )}
            <div className="form-row">
              {fields.filter((f) => f.kind !== "text").map((f) => (
                <label key={f.name} className="field">
                  {f.label}
                  {f.kind === "number" ? (
                    <input type="number" step="any" required={f.required} value={values[f.name] ?? ""} onChange={(e) => set(f.name, e.target.value)} />
                  ) : (
                    <select value={values[f.name] ?? ""} onChange={(e) => set(f.name, e.target.value)}>
                      {!f.initial && <option value="">Default</option>}
                      {f.kind === "switch" ? [<option key="t" value="true">On</option>, <option key="f" value="false">Off</option>] : f.options.map((o) => <option key={o}>{o}</option>)}
                    </select>
                  )}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="inline-form">
            <button className="btn primary" disabled={!model || missing.length > 0 || busy !== ""}>
              {busy === "price" ? "Checking the price…" : busy === "generate" ? "Starting…" : credits === null ? "Check price" : `Generate for ${credits} credits`}
            </button>
            <span className="muted small">{credits === null ? "Checking costs nothing." : "This uses your Higgsfield credits."}</span>
          </div>
          {problem && <p className="result human err" role="alert">{problem}</p>}
          {note && <p className="result human ok" role="status">{note}</p>}
        </form>
      </section>

      <section className="section">
        <div className="page-head">
          <div>
            <h2>Your latest generations</h2>
            <p className="muted small">Also what you made on higgsfield.ai or with an agent. Saving is free{campaignOk ? `: it goes to ${campaign}.` : "; first fill in “Save results in” above."}</p>
          </div>
          <button type="button" className="chip" onClick={() => void loadJobs()}>Refresh</button>
        </div>
        {!jobs ? (
          <p className="empty">Loading…</p>
        ) : !jobs.length ? (
          <p className="empty">Nothing yet.</p>
        ) : (
          <div className="grid cards">
            {jobs.map((j) => (
              <article key={j.id} className="panel hf-job">
                <div className="hf-media">
                  {j.kind === "video" ? (
                    <video src={j.url!} poster={j.preview ?? undefined} controls preload="none" playsInline />
                  ) : j.preview ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={j.preview} alt="" loading="lazy" referrerPolicy="no-referrer" />
                  ) : (
                    <span className="muted small">{j.running ? "Being made…" : j.status}</span>
                  )}
                </div>
                <b>
                  {j.model}
                  {j.credits !== null && <span className="muted small"> · {j.credits} {j.credits === 1 ? "credit" : "credits"}</span>}
                </b>
                <p className="muted small hf-prompt" title={j.prompt}>{j.prompt || "No prompt"}</p>
                <div className="inline-form">
                  {j.href ? (
                    <Link className="chip on" href={j.href}>Open {j.href.split("/").pop()}</Link>
                  ) : j.kind ? (
                    <button type="button" className="chip" disabled={!campaignOk || saving.includes(j.id)} onClick={() => void save(j.id, campaign)}>
                      {saving.includes(j.id) ? "Saving…" : "Save as version"}
                    </button>
                  ) : (
                    <span className="muted small">{j.running ? "Being made…" : j.status === "completed" ? "Not a video or image" : j.status}</span>
                  )}
                  {j.kind === "image" && <button type="button" className="chip" onClick={() => animate(j)}>Animate</button>}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
