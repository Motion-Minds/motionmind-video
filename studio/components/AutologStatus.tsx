"use client";
import { useEffect, useState } from "react";
import type { AutologStatus as Status } from "@/core/store";

type Payload = Status & { tracked: number };

/** Polls /api/autolog so the indicator flips when `motionmind ui` / `motionmind watch` starts or stops. */
function useAutolog(initial: Payload): Payload {
  const [status, setStatus] = useState(initial);
  useEffect(() => {
    let alive = true;
    const poll = () =>
      fetch("/api/autolog", { cache: "no-store" })
        .then((r) => r.json() as Promise<Payload>)
        .then((s) => alive && setStatus(s))
        .catch(() => {});
    const id = setInterval(poll, 10_000);
    const onFocus = () => document.visibilityState === "visible" && poll();
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      alive = false;
      clearInterval(id);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, []);
  return status;
}

const START_HINT = "Start it with `motionmind ui` (Studio + autolog) or `motionmind watch` in a terminal.";

/** Compact form for the sidebar. Hidden while nothing is tracked: there is nothing to log then. */
export function AutologBadge({ initial }: { initial: Payload }) {
  const s = useAutolog(initial);
  if (!s.tracked) return null;
  return (
    <div data-tour="autolog" className={`autolog ${s.running ? "on" : "off"}`} title={s.running ? `Running since ${new Date(s.since).toLocaleString()}` : START_HINT}>
      <span className="autolog-dot" aria-hidden />
      <span className="side-text">
        <b>{s.running ? "Autolog on" : "Autolog off"}</b>
        <span className="muted small">
          {s.running ? `${s.tracked} tracked project${s.tracked === 1 ? "" : "s"}` : "New renders are not being logged"}
        </span>
      </span>
    </div>
  );
}

/** Full sentence for a tracked campaign, next to the project it watches. */
export function AutologNotice({ initial }: { initial: Payload }) {
  const s = useAutolog(initial);
  return s.running ? (
    <p className="small autolog-line on" role="status">
      <span className="autolog-dot" aria-hidden /> Autolog is on: a new render in this folder appears here as a version within a few seconds.
    </p>
  ) : (
    <p className="small autolog-line off" role="status">
      <span className="autolog-dot" aria-hidden /> Autolog is off, so new renders in this folder are <b>not</b> logged right now. Start{" "}
      <code>motionmind ui</code> or <code>motionmind watch</code> in a terminal; renders made in the meantime are picked up when it starts.
    </p>
  );
}
