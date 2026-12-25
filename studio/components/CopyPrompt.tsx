"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { AgentPrompt } from "@/lib/agent-prompts";
import { copyText } from "@/lib/clipboard";
import { openAgent } from "./agent-client";

/** "Copied ✓" for a moment; on failure the preview opens with the text selected, so ⌘C / Ctrl+C still works. */
function useCopy(text: string) {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
  const pre = useRef<HTMLPreElement>(null);
  useEffect(() => {
    if (status !== "copied") return;
    const id = setTimeout(() => setStatus("idle"), 2500);
    return () => clearTimeout(id);
  }, [status]);
  useEffect(() => setStatus("idle"), [text]);
  const copy = async () => setStatus((await copyText(text)) ? "copied" : "failed");
  const selectAll = () => {
    if (!pre.current) return;
    const range = document.createRange();
    range.selectNodeContents(pre.current);
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(range);
  };
  return { status, copy, pre, selectAll };
}

/** One prompt: a copy button, what it is for, a preview, and a way to edit it in the Starter kit first. */
export function CopyPrompt({ prompt, primary = false }: { prompt: AgentPrompt; primary?: boolean }) {
  const { status, copy, pre, selectAll } = useCopy(prompt.text);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (status === "failed") {
      setOpen(true);
      requestAnimationFrame(selectAll);
    }
  }, [status, selectAll]);
  return (
    <div className="prompt-row">
      <div className="inline-form">
        <button type="button" className={`btn ${primary ? "primary" : ""}`} onClick={copy}>
          {status === "copied" ? "Copied ✓" : prompt.label}
        </button>
        <button type="button" className="btn" onClick={() => openAgent(prompt.text)}>
          Use in chat
        </button>
        <button type="button" className="chip" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          {open ? "Hide prompt" : "Preview"}
        </button>
        <Link className="chip" href={prompt.editHref}>
          Edit in Starter kit
        </Link>
      </div>
      <span className="muted small">{prompt.hint}</span>
      {status === "failed" && (
        <div className="result err" role="alert">
          Couldn&rsquo;t copy automatically. The prompt is selected below: press ⌘C (Ctrl+C), then paste it into your agent.
        </div>
      )}
      {open && (
        <pre ref={pre} className="log prompt-preview">
          {prompt.text}
        </pre>
      )}
    </div>
  );
}

/** Compact: just the button, for a page header. */
export function CopyPromptButton({ prompt }: { prompt: AgentPrompt }) {
  const { status, copy } = useCopy(prompt.text);
  if (status === "failed")
    return (
      <Link className="btn" href={prompt.editHref} title="Couldn't copy automatically; copy it by hand from the Starter kit">
        Copy failed: open in Starter kit
      </Link>
    );
  return (
    <button
      type="button"
      className="btn"
      onClick={copy}
      title={`${prompt.hint} Paste it into Claude Code, Codex, … opened in this workspace.`}
    >
      {status === "copied" ? "Copied ✓" : prompt.label}
    </button>
  );
}
