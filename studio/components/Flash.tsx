"use client";
import { usePathname } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import type { ActionState } from "@/app/actions";

const EVENT = "motionmind:flash";
type Undo = () => Promise<ActionState>;
type Flash = { state: NonNullable<ActionState>; path: string; linkLabel: string | null; undo?: Undo | null };

/**
 * Some forms disappear the moment they succeed (logging a version swaps "Not logged yet" for the Stage panel;
 * tracking swaps the form for the tracked project). Their result would vanish with them, so it is shown here instead.
 */
export function flash(state: ActionState, linkLabel: string | null = null) {
  if (state?.ok) window.dispatchEvent(new CustomEvent<Flash>(EVENT, { detail: { state, path: window.location.pathname, linkLabel } }));
}

/** Say how a one-click action ended, also when it failed, with a button that takes it back. */
export function notify(state: NonNullable<ActionState>, undo: Undo | null = null) {
  window.dispatchEvent(new CustomEvent<Flash>(EVENT, { detail: { state, path: window.location.pathname, linkLabel: null, undo } }));
}

/** Wrap a server action so a success is flashed before React swaps the page. */
export const flashing =
  <A extends unknown[]>(action: (prev: ActionState, ...args: A) => Promise<ActionState>, linkLabel: string | null = null) =>
  async (prev: ActionState, ...args: A): Promise<ActionState> => {
    const res = await action(prev, ...args);
    flash(res, linkLabel);
    return res;
  };

/** Bottom-right toast; stays until dismissed or the person leaves the page (it may carry QA notes). */
export function FlashToast({ render }: { render: (state: NonNullable<ActionState>, linkLabel: string | null) => React.ReactNode }) {
  const pathname = usePathname();
  const [current, setCurrent] = useState<Flash | null>(null);
  const [undoing, start] = useTransition();
  useEffect(() => {
    const on = (e: Event) => setCurrent((e as CustomEvent<Flash>).detail);
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  if (!current || current.path !== pathname) return null;
  return (
    <div className="toast">
      {render(current.state, current.linkLabel)}
      {current.undo && (
        <button
          type="button"
          className="btn toast-undo"
          disabled={undoing}
          onClick={() =>
            start(async () => {
              const state = await current.undo!();
              setCurrent(state && { state, path: current.path, linkLabel: null });
            })
          }
        >
          {undoing ? "Undoing…" : "Undo"}
        </button>
      )}
      <button type="button" className="toast-close" onClick={() => setCurrent(null)} aria-label="Dismiss">
        ×
      </button>
    </div>
  );
}
