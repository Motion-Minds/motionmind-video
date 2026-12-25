"use client";
import { useState } from "react";
import type { AgentId } from "@/core/agent";
import { LOGIN, type SignIn } from "@/core/sign-in";
import { checkSignIn, type InstalledAgent } from "./agent-client";
import { Command } from "./Command";

const WORDS: Record<SignIn, string> = { in: "signed in", out: "not signed in", unknown: "sign-in unknown" };
/** Also for chats with an agent that is not installed any more. */
export const LABELS: Record<AgentId, string> = { claude: "Claude Code", codex: "Codex" };

/** The state of one agent; nothing until it is known. */
export function Signed({ state }: { state?: SignIn }) {
  if (!state) return null;
  return (
    <span className="agent-signed small" title={state === "unknown" ? "This version of the agent cannot say whether it is signed in" : undefined}>
      <span className={`sign-dot ${state}`} aria-hidden />
      {WORDS[state].replace(/^./, (c) => c.toUpperCase())}
    </span>
  );
}

/** Which agent to talk to, with a dot for its sign-in state. */
export function AgentSelect({ agents, value, states, onChange }: { agents: InstalledAgent[]; value: AgentId; states: Partial<Record<AgentId, SignIn>>; onChange: (id: AgentId) => void }) {
  const state = states[value];
  return (
    <span className="agent-pick" title={state && `${LABELS[value]}: ${WORDS[state]}`}>
      {state && <span className={`sign-dot ${state}`} aria-hidden />}
      {agents.length > 1 ? (
        <select value={value} aria-label="Agent" onChange={(e) => onChange(e.target.value as AgentId)}>
          {agents.map((a) => (
            <option key={a.id} value={a.id}>
              {a.label}
              {states[a.id] === "out" && " (not signed in)"}
            </option>
          ))}
        </select>
      ) : (
        <span>{LABELS[value]}</span>
      )}
      {state && <span className="sr-only">{WORDS[state]}</span>}
    </span>
  );
}

/** How to sign in to the chosen agent; nothing when it is. Sending stays possible: the check may not know every way to sign in. */
export function SignInHelp({ agent, state }: { agent: AgentId; state?: SignIn }) {
  const [checking, setChecking] = useState(false);
  if (state !== "out") return null;
  return (
    <div className="sign-in" role="status">
      <b>{LABELS[agent]} is not signed in</b>
      <span>Run this in a terminal and follow the steps, then come back here.</span>
      <Command text={LOGIN[agent]} />
      <button type="button" className="link" style={{ justifySelf: "start" }} disabled={checking} onClick={() => (setChecking(true), void checkSignIn().finally(() => setChecking(false)))}>
        {checking ? "Checking…" : "Check again"}
      </button>
    </div>
  );
}
