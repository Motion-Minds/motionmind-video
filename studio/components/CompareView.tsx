"use client";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { timecode } from "@/core/timecode";
import { cardDetails, groupByCampaign, known, startAt, suggestionsFor, type CompareRun } from "@/lib/compare";
import type { Stage } from "@/lib/hub";
import { StagePill } from "./StagePill";
import { ShortcutHelp, useVideoShortcuts } from "./VideoShortcuts";

/** What plays: both in step, only A (0) or B (1), or nothing. */
type Playing = "both" | 0 | 1 | null;
const NAMES = ["A", "B"] as const;

const optionLabel = (r: CompareRun) => `${r.version} · ${r.registeredLabel} · ${r.stage}`;

export function CompareView({ runs, a, b }: { runs: CompareRun[]; a: string | null; b: string | null }) {
  const router = useRouter();
  const pathname = usePathname();
  const left = runs.find((r) => r.dir === a) ?? null;
  const right = runs.find((r) => r.dir === b) ?? null;
  const groups = groupByCampaign(runs);
  const suggested = left ? suggestionsFor(left, runs) : [];
  const refs = [useRef<HTMLVideoElement>(null), useRef<HTMLVideoElement>(null)];
  const [playing, setPlaying] = useState<Playing>(null);
  /** The shared position: where both are, or the one that was played or moved last. "Play both" starts here. */
  const [time, setTime] = useState(0);
  const [times, setTimes] = useState([0, 0]);
  const [durations, setDurations] = useState([0, 0]);
  const duration = Math.max(...durations);

  const select = (side: "a" | "b", dir: string) => {
    let nextB = side === "b" ? dir : b;
    if (side === "a") {
      // A new A gets a B from its own campaign, unless B was already picked there.
      const newA = runs.find((r) => r.dir === dir);
      if (newA && (!right || right.dir === dir || right.project !== newA.project)) nextB = suggestionsFor(newA, runs)[0]?.dir ?? null;
    }
    const q = new URLSearchParams({ ...(side === "a" ? { a: dir } : a ? { a } : {}), ...(nextB ? { b: nextB } : {}) });
    router.replace(`${pathname}?${q}`);
  };
  const el = (i: number) => refs[i].current;
  const put = (list: number[], i: number, value: number) => list.map((v, n) => (n === i ? value : v));
  const allPaused = () => refs.every((r) => !r.current || r.current.paused);
  const start = (v: HTMLVideoElement) => void v.play().catch(() => allPaused() && setPlaying(null));

  const pause = () => {
    refs.forEach((r) => r.current?.pause());
    setPlaying(null);
  };
  /** Move one video, or both to the same moment. */
  const seek = (to: number, only: number | null = null) => {
    const t = Math.max(0, Math.min(to, only === null ? duration || to : durations[only] || to));
    refs.forEach((r, i) => {
      const v = r.current;
      if (!v || (only !== null && only !== i)) return;
      const at = Math.min(t, v.duration || t);
      v.currentTime = at;
      setTimes((list) => put(list, i, at));
      if (playing === "both" && v.paused && at < v.duration) start(v); // it had ended before the other one
    });
    setTime(t);
  };
  const playBoth = () => {
    const from = startAt(time, durations);
    setPlaying("both");
    setTime(from);
    for (const { current: v } of refs) {
      if (!v) continue;
      const at = Math.min(from, v.duration || from);
      if (Math.abs(v.currentTime - at) > 1 / 30) v.currentTime = at;
      if (v.duration && at >= v.duration) v.pause(); // over already; playing it would start it again
      else start(v);
    }
  };
  /** Only this one, from where it is, with its own sound. */
  const playOne = (i: 0 | 1) => {
    el(1 - i)?.pause();
    setPlaying(i);
    const v = el(i);
    if (v) start(v);
  };

  const onTime = (i: number, v: HTMLVideoElement) => {
    setTimes((list) => put(list, i, v.currentTime));
    if (playing === i) setTime(v.currentTime);
    if (playing !== "both") return;
    // A is the clock, until it ends before B. The other one is nudged when it drifts more than one frame at 30 fps.
    const [first, second] = [el(0), el(1)];
    const clock = first?.ended && second && !second.ended ? 1 : 0;
    if (i !== clock) return;
    setTime(v.currentTime);
    const other = el(1 - i);
    if (other && !other.ended && v.currentTime <= other.duration && Math.abs(other.currentTime - v.currentTime) > 1 / 30) other.currentTime = v.currentTime;
  };
  // Also when the browser stops it: a media key, or another version picked.
  const onPause = (v: HTMLVideoElement) => {
    if (!v.ended && allPaused()) setPlaying(null);
  };
  const onEnded = () => {
    if (!allPaused()) return;
    setTime(playing === "both" ? duration : 0);
    setPlaying(null);
  };
  const onMeta = (i: number, v: HTMLVideoElement) => setDurations((list) => put(list, i, v.duration || 0));

  const [helpOpen, setHelpOpen] = useState(false);
  const fps = left?.fps && left.fps > 0 ? left.fps : 30; // frame steps use A's frame rate
  useVideoShortcuts(
    {
      toggle: () => (playing === null ? playBoth() : pause()),
      step: (n) => (pause(), seek(time + n / fps)),
      jump: (s) => seek(time + s, typeof playing === "number" ? playing : null),
      help: () => setHelpOpen((o) => !o),
    },
    Boolean(left && right),
  );

  // Another version picked: everything stops. A video can also have loaded before the page was ready to listen.
  useEffect(() => {
    refs.forEach((r) => r.current?.pause());
    setPlaying(null);
    setTimes(refs.map((r) => r.current?.currentTime ?? 0));
    setDurations(refs.map((r) => r.current?.duration || 0));
    setTime(refs[0].current?.currentTime ?? 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left?.dir, right?.dir]);

  const keys = [...new Set([...Object.keys(left?.fields ?? {}), ...Object.keys(right?.fields ?? {})])];
  return (
    <>
      <div className="compare-grid" data-tour="compare">
        {([0, 1] as const).map((i) => {
          const side = i === 0 ? "a" : "b";
          const run = side === "a" ? left : right;
          return (
            <section key={side} className={`panel compare-card ${playing === i ? "on" : ""}`} aria-label={`Version ${NAMES[i]}`}>
              <select aria-label={`Version ${NAMES[i]}`} value={run?.dir ?? ""} onChange={(e) => select(side, e.target.value)} style={{ marginBottom: 6 }}>
                <option value="" disabled>
                  Select version {side.toUpperCase()}…
                </option>
                {side === "b" && suggested.length > 0 && (
                  <optgroup label={`Suggested for A · ${left!.project}`}>
                    {suggested.map((r) => (
                      <option key={`s-${r.dir}`} value={r.dir}>
                        {optionLabel(r)}
                      </option>
                    ))}
                  </optgroup>
                )}
                {groups.map((g) => (
                  <optgroup key={g.project} label={g.project}>
                    {g.runs.map((r) => (
                      <option key={r.dir} value={r.dir}>
                        {optionLabel(r)}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
              <p className="muted small" style={{ marginBottom: 10, height: "1.4em", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                {run && `${run.project} · logged ${run.registeredLabel}`}
                {side === "b" && run && run.dir === suggested[0]?.dir &&
                  (run.registeredAt < left!.registeredAt || (run.registeredAt === left!.registeredAt && run.versionNumber < left!.versionNumber)
                    ? " · suggested: the version before A"
                    : " · suggested: the version after A")}
              </p>
              <div className="player">
                {run ? (
                  <video
                    ref={refs[i]}
                    src={run.mp4Url}
                    playsInline
                    preload="auto"
                    muted={i === 1 && playing !== 1}
                    onLoadedMetadata={(e) => onMeta(i, e.currentTarget)}
                    onTimeUpdate={(e) => onTime(i, e.currentTarget)}
                    onPause={(e) => onPause(e.currentTarget)}
                    onEnded={onEnded}
                  />
                ) : (
                  <div className="empty">Nothing selected</div>
                )}
              </div>
              {run && (
                <>
                  <div className="transport">
                    <button type="button" className="btn" onClick={() => (playing === i ? pause() : playOne(i))}>
                      {playing === i ? `Pause ${NAMES[i]}` : `Play ${NAMES[i]}`}
                    </button>
                    {/* While both play they stay together, so this moves both. */}
                    <input
                      type="range"
                      aria-label={`Position in ${NAMES[i]}`}
                      min={0}
                      max={durations[i] || 1}
                      step={0.01}
                      value={times[i]}
                      onChange={(e) => seek(Number(e.target.value), playing === "both" ? null : i)}
                    />
                    <span className="mono small">
                      {timecode(times[i])} / {timecode(durations[i])}
                    </span>
                  </div>
                  <VersionDetails run={run} />
                </>
              )}
            </section>
          );
        })}
      </div>
      {left && right && (
        <>
          <div className="transport compare-both">
            <button type="button" className="btn primary" onClick={() => (playing === "both" ? pause() : playBoth())}>
              {playing === "both" ? "Pause both" : "Play both"}
            </button>
            <input type="range" aria-label="Position in both" min={0} max={duration || 1} step={0.01} value={time} onChange={(e) => seek(Number(e.target.value))} />
            {/* Same m:ss.t timecode as review comments, so a time read here can be typed into a comment. */}
            <span className="mono small">
              {timecode(time)} / {timecode(duration)}
            </span>
          </div>
          <p className="muted small" style={{ marginBottom: 14 }}>
            Together, the sound comes from A and B is muted. On its own, each plays with its own sound.
          </p>
          <div style={{ marginBottom: 14 }}>
            <ShortcutHelp open={helpOpen} onToggle={() => setHelpOpen((o) => !o)} />
          </div>
          <table className="diff-table panel">
            <thead>
              <tr>
                <th scope="col">Field</th>
                <th scope="col">A · {left.version}</th>
                <th scope="col">B · {right.version}</th>
              </tr>
            </thead>
            <tbody>
              {keys.map((k) => {
                const va = left.fields[k] ?? "—";
                const vb = right.fields[k] ?? "—";
                return (
                  <tr key={k} className={va !== vb ? "changed" : ""}>
                    <th scope="row">
                      {k}
                      {va !== vb && <span className="sr-only"> (different)</span>}
                    </th>
                    {[va, vb].map((v, n) => (
                      <td key={n} className={known(v) ? "" : "none"}>
                        {v}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      )}
    </>
  );
}

function VersionDetails({ run }: { run: CompareRun }) {
  const details = cardDetails(run.fields);
  const logged = run.stage !== "not logged";
  const issues = run.qaIssues ?? [];
  return (
    <div className="compare-details">
      <div className="compare-title">
        <h2>{run.title ?? run.version}</h2>
        <StagePill stage={logged ? (run.stage as Stage) : null} />
        {run.qaIssues && <span className={`pill ${issues.length ? "pill-bad" : "pill-ok"}`}>{issues.length ? "QA ✗" : "QA ✓"}</span>}
      </div>
      {issues.length > 0 && <p className="muted small">{issues.join(" · ")}</p>}
      {logged ? (
        <dl className="kv">
          {details.map(([k, v]) => (
            <div key={k} style={{ display: "contents" }}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="muted small">Not logged yet, so nothing has been measured. Open the version to log it.</p>
      )}
      <Link className="link small" href={`/r/${run.project}/${run.version}`}>
        Open {run.version}
      </Link>
    </div>
  );
}
