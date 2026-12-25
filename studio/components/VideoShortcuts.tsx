"use client";
import { useEffect, useRef } from "react";

export interface VideoKeyActions {
  toggle: () => void;
  /** Move by whole frames (negative = back); pauses first so the frame stays put. */
  step: (frames: number) => void;
  jump: (seconds: number) => void;
  /** Start a comment at the current moment (version page only). */
  comment?: () => void;
  help: () => void;
}

/** Shown in the help panel; same keys as most video review tools (Frame.io, YouTube). */
export const SHORTCUTS: { keys: string[]; label: string; needs?: "comment" }[] = [
  { keys: ["Space", "K"], label: "Play / pause" },
  { keys: [",", "."], label: "One frame back / forward" },
  { keys: ["J", "L"], label: "5 seconds back / forward" },
  { keys: ["C"], label: "Comment at this moment", needs: "comment" },
  { keys: ["?"], label: "Show / hide shortcuts" },
];

/** Typing, picking, pressing and the agent window keep their own keys; Space on a focused video or button is left to the browser. */
function ownsKey(target: EventTarget | null, key: string): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target.closest("input, textarea, select, .agent")) return true;
  return key === " " && Boolean(target.closest("button, a, summary, video"));
}

export function useVideoShortcuts(actions: VideoKeyActions, enabled = true) {
  // Read the latest actions without re-binding the listener on every render.
  const ref = useRef(actions);
  ref.current = actions;
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || ownsKey(e.target, e.key)) return;
      const a = ref.current;
      const run: Record<string, (() => void) | undefined> = {
        " ": a.toggle,
        k: a.toggle,
        ",": () => a.step(-1),
        ".": () => a.step(1),
        j: () => a.jump(-5),
        l: () => a.jump(5),
        c: a.comment,
        "?": a.help,
      };
      const fn = run[e.key.length === 1 ? e.key.toLowerCase() : e.key];
      if (!fn) return;
      e.preventDefault();
      fn();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled]);
}

/** Standard controls for one <video>, shared by the version page and Compare's per-video math. */
export function videoActions(get: () => HTMLVideoElement[], fps: number) {
  const clamp = (v: HTMLVideoElement, t: number) => Math.max(0, Math.min(t, Number.isFinite(v.duration) ? v.duration : t));
  return {
    step: (frames: number) => {
      for (const v of get()) {
        v.pause();
        v.currentTime = clamp(v, v.currentTime + frames / fps);
      }
    },
    jump: (seconds: number) => {
      for (const v of get()) v.currentTime = clamp(v, v.currentTime + seconds);
    },
  };
}

export function ShortcutHelp({ open, onToggle, comment = false }: { open: boolean; onToggle: () => void; comment?: boolean }) {
  const items = SHORTCUTS.filter((s) => !s.needs || comment);
  return (
    <div className="shortcuts">
      <button type="button" className="chip" onClick={onToggle} aria-expanded={open}>
        ⌨ Shortcuts
      </button>
      {open && (
        <dl className="shortcut-list">
          {items.map((s) => (
            <div key={s.label}>
              <dt>
                {s.keys.map((k) => (
                  <kbd key={k}>{k}</kbd>
                ))}
              </dt>
              <dd>{s.label}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
