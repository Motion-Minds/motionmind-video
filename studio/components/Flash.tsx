"use client";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import type { ActionState } from "@/app/actions";

const EVENT = "motionmind:flash";
type Flash = { state: NonNullable<ActionState>; path: string; linkLabel: string | null };

/**
 * Some forms disappear the moment they succeed (logging a version swaps "Not logged yet" for the Stage panel;
 * tracking swaps the form for the tracked project). Their result would vanish with them, so it is shown here instead.
 */
export function flash(state: ActionState, linkLabel: string | null = null) {
  if (state?.ok) window.dispatchEvent(new CustomEvent<Flash>(EVENT, { detail: { state, path: window.location.pathname, linkLabel } }));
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
  useEffect(() => {
    const on = (e: Event) => setCurrent((e as CustomEvent<Flash>).detail);
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  if (!current || current.path !== pathname) return null;
  return (
    <div className="toast">
      {render(current.state, current.linkLabel)}
      <button type="button" className="toast-close" onClick={() => setCurrent(null)} aria-label="Dismiss">
        ×
      </button>
    </div>
  );
}
