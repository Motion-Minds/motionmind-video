"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Need } from "@/lib/ready";
import { recall, remember } from "./agent-client";
import { Command } from "./Command";

const HIDDEN_KEY = "motionmind.ready-hidden";
type Part = "computer" | "render";

/** What to install before the first video. Shows nothing when all is there, and looks again when you come back from the terminal. */
export function Ready() {
  const [found, setFound] = useState<Partial<Record<Part, Need[]>>>({});
  const [checking, setChecking] = useState(false);
  const [hidden, setHidden] = useState("");
  const busy = useRef(false);

  const look = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setChecking(true);
    const ask = (part: Part) =>
      fetch(`/api/ready?part=${part}`, { cache: "no-store" })
        .then((r) => r.json() as Promise<{ needs: Need[] }>)
        .then(({ needs }) => setFound((f) => ({ ...f, [part]: needs })))
        .catch(() => {}); // the Studio stopped, or the check itself failed: nothing useful to say here
    await Promise.all([ask("computer"), ask("render")]);
    busy.current = false;
    setChecking(false);
  }, []);
  useEffect(() => {
    setHidden(recall(HIDDEN_KEY) ?? "");
    void look();
  }, [look]);

  const needs = [...(found.computer ?? []), ...(found.render ?? [])];
  const missing = needs.length > 0;
  useEffect(() => {
    if (!missing) return;
    const back = () => document.visibilityState === "visible" && void look();
    window.addEventListener("focus", back);
    document.addEventListener("visibilitychange", back);
    return () => {
      window.removeEventListener("focus", back);
      document.removeEventListener("visibilitychange", back);
    };
  }, [missing, look]);

  // Hiding covers what was listed then; anything else that goes missing later shows the list again.
  const shown = needs.some((n) => !hidden.split(",").includes(n.id));
  if (!shown) return null;
  const hide = () => {
    const ids = needs.map((n) => n.id).join(",");
    setHidden(ids);
    remember(HIDDEN_KEY, ids);
  };
  return (
    <section className="panel ready" aria-labelledby="ready-title">
      <div className="ready-head">
        <h2 id="ready-title">{needs.length === 1 ? "One thing to set up" : `${needs.length} things to set up`}</h2>
        <button type="button" className="chip" onClick={hide}>
          Hide
        </button>
      </div>
      <ol>
        {needs.map((n) => (
          <li key={n.id}>
            <b>{n.title}</b>
            <span className="muted small">{n.why}</span>
            {n.command && <Command text={n.command} />}
            {n.links && (
              <div className="inline-form">
                {n.links.map((l) => (
                  <a key={l.href} className="chip" href={l.href} target="_blank" rel="noreferrer">
                    {l.label} ↗
                  </a>
                ))}
              </div>
            )}
          </li>
        ))}
      </ol>
      <div className="ready-foot muted small">
        <button type="button" className="btn" onClick={() => void look()} disabled={checking}>
          {checking ? "Checking…" : "Check again"}
        </button>
        <span>
          Run the commands in a terminal; this list updates when you come back. Still listed after installing? Restart the Studio: <code>Ctrl+C</code>, then{" "}
          <code>motionmind ui</code>.
        </span>
      </div>
    </section>
  );
}
