// Renders started from the Studio, so a page can show "rendering since …" after a reload and the cancel route can stop one.
// Kept on globalThis: server actions and route handlers may load separate copies of this module in one server process.
import { SLUG, VERSION } from "@/core/store";

export interface ActiveRender {
  controller: AbortController;
  startedAt: number;
}

const g = globalThis as { __motionmindRenders?: Map<string, ActiveRender> };
const active = (g.__motionmindRenders ??= new Map());

/** One key per render target: a run (`demo/x@v2-cut`) or a campaign's tracked project (`demo/x@tracked`). */
export function renderKey(brand: string, campaign: string, version: string): string | null {
  if (!SLUG.test(brand) || !SLUG.test(campaign) || (version && !VERSION.test(version))) return null;
  return `${brand}/${campaign}@${version || "tracked"}`;
}

/** Register a render; null when the same target is already rendering. */
export function startRender(key: string): ActiveRender | null {
  if (active.has(key)) return null;
  const entry = { controller: new AbortController(), startedAt: Date.now() };
  active.set(key, entry);
  return entry;
}

export function finishRender(key: string, entry: ActiveRender) {
  if (active.get(key) === entry) active.delete(key);
}

export function cancelRender(key: string): boolean {
  const entry = active.get(key);
  if (!entry) return false;
  entry.controller.abort();
  return true;
}

/** Epoch ms the target's render started, or null when none is running. */
export const renderStartedAt = (key: string | null): number | null => (key ? (active.get(key)?.startedAt ?? null) : null);
