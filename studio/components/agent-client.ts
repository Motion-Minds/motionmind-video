"use client";
// What the agent window (AgentPanel) and the agent box (AgentBox) share in the browser.
import { useEffect, useState, useSyncExternalStore } from "react";
import type { AgentId, AgentMode } from "@/core/agent";
import type { SignIn } from "@/core/sign-in";

export interface InstalledAgent {
  id: AgentId;
  label: string;
}

const OPEN_EVENT = "motionmind:agent";
const ASK_EVENT = "motionmind:ask";
export const MODE_KEY = "motionmind.agent-mode";
export const AGENT_KEY = "motionmind.agent";
export const LANGUAGE_KEY = "motionmind.language";
export const REVIEWER_KEY = "motionmind.reviewer";

/** Open the conversation, with `text` ready to edit and send. */
export const openAgent = (text = "") => window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: text }));
export function onOpenAgent(listener: (text: string) => void): () => void {
  const on = (e: Event) => listener((e as CustomEvent<string>).detail);
  window.addEventListener(OPEN_EVENT, on);
  return () => window.removeEventListener(OPEN_EVENT, on);
}

/** Open the popup that asks what to make; works on every page. */
export const openAsk = () => window.dispatchEvent(new CustomEvent(ASK_EVENT, { detail: false }));
/** The same popup, for work that is finished already. */
export const openImport = () => window.dispatchEvent(new CustomEvent(ASK_EVENT, { detail: true }));
export function onOpenAsk(listener: (importing: boolean) => void): () => void {
  const on = (e: Event) => listener((e as CustomEvent<boolean>).detail);
  window.addEventListener(ASK_EVENT, on);
  return () => window.removeEventListener(ASK_EVENT, on);
}

/** Pages with something to watch while you talk about it: the conversation opens beside them instead of over them. */
export const besidePage = (pathname: string) => pathname.startsWith("/r/") || pathname.startsWith("/compare");

/** ⌘K on a Mac, Ctrl K elsewhere (Ctrl K deletes text on a Mac). */
export const isMac = () => /Mac|iPhone|iPad/.test(navigator.platform);

const READ_HINT = "Looks at files and answers. Changes nothing.";
export const HINTS: Record<AgentId, Record<AgentMode, string>> = {
  claude: { edit: "Changes files in this workspace and runs MotionMind and HyperFrames. Other commands are refused.", read: READ_HINT },
  /** Shown, not only on hover: without it creating a version seems broken. */
  codex: { edit: "Changes files in this workspace, without internet access. It can create and render versions once you allow that in Codex (see the README); until then, use the Studio’s buttons.", read: READ_HINT },
};

export const recall = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; // storage blocked: the defaults are fine
  }
};
export const remember = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* see above */
  }
};

/** Null when it worked, else what to tell the person. */
export async function postAgent(body: Record<string, unknown>): Promise<string | null> {
  try {
    const res = await fetch("/api/agent", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (res.ok) return null;
    const answer = (await res.json().catch(() => null)) as { message?: string } | null;
    return answer?.message ?? "The Studio could not do that.";
  } catch {
    return "The Studio is not answering. Is it still running?";
  }
}

// Whether each agent is signed in, asked once for every part of the page that shows it.
type SignIns = Partial<Record<AgentId, SignIn>>;
let signIns: SignIns = {};
let asking: Promise<void> | null = null;
const signInWatchers = new Set<() => void>();
/** `fresh`: do not believe what the server remembers. */
export function checkSignIn(fresh = false): Promise<void> {
  asking ??= fetch(`/api/agent/status${fresh ? "?fresh" : ""}`, { cache: "no-store" })
    .then((r) => (r.ok ? (r.json() as Promise<SignIns>) : signIns))
    .then((found) => {
      signIns = found;
      signInWatchers.forEach((w) => w());
    })
    .catch(() => {}) // the Studio stopped; what was known stays
    .finally(() => (asking = null));
  return asking;
}
const nobody: SignIns = {};
/** Asks when first shown, and again when you come back from the terminal while an agent is signed out. */
export function useSignIn(enabled: boolean): SignIns {
  const states = useSyncExternalStore(
    (w) => (signInWatchers.add(w), () => signInWatchers.delete(w)),
    () => signIns,
    () => nobody,
  );
  const someOut = Object.values(states).includes("out");
  useEffect(() => {
    if (enabled && !Object.keys(signIns).length) void checkSignIn();
  }, [enabled]);
  useEffect(() => {
    if (!enabled || !someOut) return;
    const back = () => void checkSignIn();
    window.addEventListener("focus", back);
    return () => window.removeEventListener("focus", back);
  }, [enabled, someOut]);
  return states;
}
/** The one picked before, else one that is signed in, else the first. */
export const chooseAgent = (agents: InstalledAgent[], picked: AgentId | null, states: SignIns): AgentId =>
  (agents.find((a) => a.id === picked) ?? agents.find((a) => states[a.id] === "in") ?? agents[0])?.id ?? "claude";

// When the current turn started, for parts of the page outside the panel. The panel is the one connected to the server.
let working: number | null = null;
const watchers = new Set<() => void>();
export function publishAgentSince(since: number | null) {
  if (since === working) return;
  working = since;
  watchers.forEach((w) => w());
}
export const useAgentSince = () =>
  useSyncExternalStore(
    (w) => (watchers.add(w), () => watchers.delete(w)),
    () => working,
    () => null,
  );

export function useElapsed(since: number | null): string {
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (since === null) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [since]);
  const s = since === null ? 0 : Math.max(0, Math.floor((now - since) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
