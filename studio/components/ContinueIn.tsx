"use client";
import { useEffect, useRef, useState } from "react";
import { copyText } from "@/lib/clipboard";
import { continueCommand, type Continued, type TERMINAL_AGENTS } from "@/lib/continue";
import { answerIn } from "@/lib/language";
import { AGENT_KEY, LANGUAGE_KEY, recall } from "./agent-client";

export interface ContinueProps {
  /** The ones on this computer. */
  agents: typeof TERMINAL_AGENTS;
  /** The workspace, on a computer with or without Windows. */
  root: string;
  windows: boolean;
  about: Continued;
  /** For a chat that cannot open folders. */
  chat: string;
  path: string;
}

/** Copies what is needed to go on somewhere else. The main button is for the agent chosen in Settings; the arrow has the rest. */
export function ContinueIn({ agents, root, windows, about, chat, path }: ContinueProps) {
  const [picked, setPicked] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState<{ ok: boolean; hint: string; text: string } | null>(null);
  /** The menu opens to the side with room for it. */
  const [left, setLeft] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const arrow = useRef<HTMLButtonElement>(null);
  const copied = useRef<HTMLPreElement>(null);
  useEffect(() => setPicked(recall(AGENT_KEY)), []);
  const main = agents.find((a) => a.id === picked) ?? agents[0];

  const shown = open || done !== null;
  useEffect(() => {
    if (!shown) return;
    const close = () => (setOpen(false), setDone(null));
    const onDown = (e: PointerEvent) => !box.current?.contains(e.target as Node) && close();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (box.current?.contains(document.activeElement)) arrow.current?.focus();
      close();
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [shown]);
  // Refused by the browser: leave the text selected, so ⌘C / Ctrl+C still works.
  useEffect(() => {
    if (done && !done.ok && copied.current) window.getSelection()?.selectAllChildren(copied.current);
  }, [done]);

  const place = () => box.current && setLeft(box.current.getBoundingClientRect().left + 370 < document.documentElement.clientWidth);
  const copy = async (text: string, hint: string) => {
    const ok = await copyText(text);
    place();
    setOpen(false);
    setDone({ ok, hint, text });
    arrow.current?.focus();
  };
  const terminal = (a: ContinueProps["agents"][number]) => copy(continueCommand(a.id, root, { ...about, language: recall(LANGUAGE_KEY) }, windows), "Paste it in a terminal and press Enter.");
  const copyChat = () => copy([chat, answerIn(recall(LANGUAGE_KEY))].filter(Boolean).join(" "), "Paste it in ChatGPT, Claude or another chat.");
  return (
    <div className={`continue ${left ? "left" : ""}`} ref={box}>
      <button type="button" className="btn" onClick={() => void (main ? terminal(main) : copyChat())}>
        {main ? `Continue in ${main.label}` : "Copy for a chat"}
      </button>
      <button
        ref={arrow}
        type="button"
        className="btn"
        aria-label="More ways to continue"
        aria-expanded={open}
        onClick={() => (place(), setDone(null), setOpen(!open))}
      >
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      {open && (
        <div className="continue-menu">
          {agents.filter((a) => a !== main).map((a) => (
            <button key={a.id} type="button" onClick={() => void terminal(a)}>
              {a.label}
            </button>
          ))}
          <button type="button" onClick={() => void copyChat()}>
            Copy for ChatGPT or another chat
          </button>
          <button type="button" onClick={() => void copy(path, "The folder on this computer.")}>
            Copy path
          </button>
        </div>
      )}
      <div role="status">
        {done && (
          <div className="continue-menu continue-done">
            <b>{done.ok ? "Copied ✓" : "Press ⌘C (Ctrl+C) to copy"}</b>
            <span className="muted small">{done.hint}</span>
            <pre ref={copied} className="log">{done.text}</pre>
          </div>
        )}
      </div>
    </div>
  );
}
