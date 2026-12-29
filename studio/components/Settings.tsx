"use client";
import Link from "next/link";
import { useActionState, useCallback, useEffect, useState } from "react";
import { saveSounds, setProtected } from "@/app/actions";
import type { AgentId, AgentMode } from "@/core/agent";
import type { Check } from "@/core/checks";
import type { HfAccount } from "@/core/higgsfield";
import type { Settings } from "@/core/settings";
import { LANGUAGES } from "@/lib/language";
import { Result } from "./ActionForms";
import { AGENT_KEY, checkSignIn, chooseAgent, HINTS, LANGUAGE_KEY, MODE_KEY, recall, remember, REVIEWER_KEY, useSignIn, type InstalledAgent } from "./agent-client";
import { Signed, SignInHelp } from "./AgentStatus";

/** Kept in this browser, and used from the next time the agent window opens or a version is reviewed. */
export function Preferences({ agents, exposed }: { agents: InstalledAgent[]; exposed: boolean }) {
  const states = useSignIn(!exposed);
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<AgentId | null>(null);
  const [mode, setMode] = useState<AgentMode>("edit");
  const [language, setLanguage] = useState("");
  useEffect(() => {
    setName(recall(REVIEWER_KEY) ?? "");
    setPicked(recall(AGENT_KEY) as AgentId | null);
    setLanguage(recall(LANGUAGE_KEY) ?? "");
    if (recall(MODE_KEY) === "read") setMode("read");
  }, []);
  const agent = chooseAgent(agents, picked, states);
  return (
    <section className="panel">
      <h2>Preferences</h2>
      <p className="muted small">Saved as you change them, in this browser only.</p>
      <div className="form-row">
        <label className="field">
          Your name in reviews
          <input value={name} maxLength={80} placeholder="e.g. Alex" onChange={(e) => (setName(e.target.value), remember(REVIEWER_KEY, e.target.value))} />
        </label>
        {agents.length > 1 && !exposed && (
          <label className="field">
            Agent
            <select value={agent} onChange={(e) => (setPicked(e.target.value as AgentId), remember(AGENT_KEY, e.target.value))}>
              {agents.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
            </select>
          </label>
        )}
        {agents.length > 0 && !exposed && (
          <label className="field">
            What the agent may do
            <select value={mode} aria-describedby="settings-mode" onChange={(e) => (setMode(e.target.value as AgentMode), remember(MODE_KEY, e.target.value))}>
              <option value="edit">Make and change things</option>
              <option value="read">Only read and answer</option>
            </select>
          </label>
        )}
        {!exposed && (
          <label className="field">
            Agents answer in
            <select value={language} onChange={(e) => (setLanguage(e.target.value), remember(LANGUAGE_KEY, e.target.value))}>
              <option value="">The language I write in</option>
              {LANGUAGES.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
        )}
      </div>
      {agents.length > 0 && !exposed && <p id="settings-mode" className="muted small">{HINTS[agent][mode]}</p>}
    </section>
  );
}

function higgsfieldWords(a: HfAccount | string): { dot: string; text: string } {
  if (typeof a === "string") return { dot: "", text: a };
  if (a.state === "ready") return { dot: "in", text: `Connected${a.plan ? ` · ${a.plan} plan` : ""}${a.credits === null ? "" : ` · ${a.credits} credits left`}` };
  if (a.state === "missing") return { dot: "", text: "Not installed" };
  if (a.state === "error") return { dot: "out", text: a.message };
  return { dot: "out", text: a.state === "workspace" ? "Choose a Higgsfield workspace" : "Not signed in" };
}

export function Connections({ agents, exposed }: { agents: InstalledAgent[]; exposed: boolean }) {
  const states = useSignIn(!exposed);
  const [higgsfield, setHiggsfield] = useState<HfAccount | string | null>(null);
  const [checking, setChecking] = useState(false);
  const look = useCallback(
    () =>
      fetch("/api/higgsfield", { cache: "no-store" })
        .then(async (r) => setHiggsfield(r.ok ? ((await r.json()) as HfAccount) : "Higgsfield could not be checked."))
        .catch(() => setHiggsfield("Higgsfield could not be checked.")),
    [],
  );
  useEffect(() => {
    if (!exposed) void look();
  }, [exposed, look]);
  if (exposed)
    return (
      <section className="panel">
        <h2>Connections</h2>
        <p className="muted">The agents and Higgsfield are off while the Studio can be reached from other computers (--host).</p>
      </section>
    );
  const hf = higgsfield === null ? null : higgsfieldWords(higgsfield);
  const again = () => (setChecking(true), void Promise.all([checkSignIn(true), look()]).finally(() => setChecking(false)));
  return (
    <section className="panel">
      <div className="ready-head">
        <h2>Connections</h2>
        <button type="button" className="chip" onClick={again} disabled={checking}>{checking ? "Checking…" : "Check again"}</button>
      </div>
      <ul className="settings-list">
        {agents.map((a) => (
          <li key={a.id}>
            <b>{a.label}</b>
            {states[a.id] ? <Signed state={states[a.id]} /> : <span className="muted small">Checking…</span>}
            <SignInHelp agent={a.id} state={states[a.id]} />
          </li>
        ))}
        {!agents.length && (
          <li>
            <b>Agent</b>
            <span className="muted small">Neither Claude Code nor Codex is installed. The <Link className="link" href="/">home page</Link> says how.</span>
          </li>
        )}
        <li>
          <b>Higgsfield</b>
          {hf ? <span className="agent-signed small"><span className={`sign-dot ${hf.dot}`} aria-hidden />{hf.text}</span> : <span className="muted small">Checking…</span>}
          <Link className="link small" href="/higgsfield">{hf?.dot === "in" || !hf ? "Open" : "Set it up"}</Link>
        </li>
      </ul>
    </section>
  );
}

export function SoundLibrary({ sounds, locked }: { sounds: Settings["sounds"]; locked: boolean }) {
  const [state, action, pending] = useActionState(saveSounds, null);
  return (
    <form action={action} className="settings-part">
      <h3>Sound library</h3>
      <p className="muted small">
        {sounds.problem ?? <>{sounds.count} sound{sounds.count === 1 ? "" : "s"} in <span className="mono">{sounds.folder}</span></>}
        {sounds.fixed && ". Set by MOTIONMIND_SFX, so it cannot be changed here."}
      </p>
      {!locked && !sounds.fixed && (
        <div className="settings-line">
          <input key={sounds.configured} name="folder" defaultValue={sounds.configured} aria-label="Folder of the sound library" placeholder="Empty: the default sounds" />
          <button className="btn" disabled={pending}>{pending ? "Saving…" : "Save"}</button>
        </div>
      )}
      <Result state={state} />
    </form>
  );
}

export function ProtectedFolders({ folders, locked }: { folders: Settings["protected"]; locked: boolean }) {
  const [state, action, pending] = useActionState(setProtected, null);
  const [asking, setAsking] = useState<string | null>(null);
  useEffect(() => {
    if (state?.ok) setAsking(null);
  }, [state]);
  return (
    <div className="settings-part">
      <h3>Protected folders</h3>
      <p className="muted small">MotionMind never saves anything in these, so your own projects stay as they are.</p>
      {folders.length > 0 && (
        <ul className="settings-list">
          {folders.map((f) => (
            <li key={f.path}>
              <span className="mono small settings-path">{f.path}</span>
              {!f.exists && <span className="muted small">not found</span>}
              {!locked &&
                (asking === f.path ? (
                  <form action={action} className="inline-form">
                    <input type="hidden" name="folder" value={f.path} />
                    <button className="chip danger" name="do" value="remove" disabled={pending}>Stop protecting</button>
                    <button type="button" className="chip" onClick={() => setAsking(null)}>Cancel</button>
                  </form>
                ) : (
                  <button type="button" className="chip" aria-label={`Remove ${f.path}`} onClick={() => setAsking(f.path)}>Remove</button>
                ))}
            </li>
          ))}
        </ul>
      )}
      {!locked && (
        <form action={action} className="settings-line">
          <input name="folder" required aria-label="Folder to protect" placeholder="~/Projects/my-app" />
          <button className="btn" name="do" value="add" disabled={pending}>Protect</button>
        </form>
      )}
      <Result state={state} />
    </div>
  );
}

type Row = Pick<Check, "id" | "name" | "ok" | "detail" | "required">;

/** The same checks as `motionmind doctor`. */
export function Computer() {
  const [rows, setRows] = useState<Record<"computer" | "render", Row[] | null>>({ computer: null, render: null });
  const [checking, setChecking] = useState(true);
  const [failed, setFailed] = useState(false);
  const look = useCallback(async (fresh: boolean) => {
    setChecking(true);
    setFailed(false);
    const ask = async (part: "computer" | "render") => {
      const res = await fetch(`/api/ready?part=${part}&all${fresh ? "&fresh" : ""}`, { cache: "no-store" });
      const { checks } = (await res.json()) as { checks: Row[] };
      setRows((r) => ({ ...r, [part]: checks }));
    };
    const done = await Promise.allSettled([ask("computer"), ask("render")]);
    setFailed(done.some((d) => d.status === "rejected"));
    setChecking(false);
  }, []);
  useEffect(() => void look(false), [look]);
  return (
    <section className="panel">
      <div className="ready-head">
        <h2>This computer</h2>
        <button type="button" className="chip" onClick={() => void look(true)} disabled={checking}>{checking ? "Checking…" : "Check again"}</button>
      </div>
      <p className="muted small">What MotionMind needs to make a video. The same as <code>motionmind doctor</code>.</p>
      <ul className="settings-list">
        {[...(rows.computer ?? []), ...(rows.render ?? [])].map((c) => (
          <li key={c.id}>
            <b><span className={c.ok ? "settings-ok" : "settings-bad"} aria-hidden>{c.ok ? "✓" : "!"}</span> {c.name}<span className="sr-only">{c.ok ? ": ok" : ": needs attention"}</span></b>
            <span className="muted small settings-path">{c.detail}</span>
          </li>
        ))}
      </ul>
      {checking && !rows.render && <p className="muted small">Checking HyperFrames can take a moment…</p>}
      {failed && <p className="muted small" role="alert">Some checks could not be done. Try again.</p>}
    </section>
  );
}
