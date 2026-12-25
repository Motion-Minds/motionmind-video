"use client";
import { useEffect, useRef, useState } from "react";
import { copyText } from "@/lib/clipboard";

/** A command to run in a terminal, with a copy button. */
export function Command({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const code = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!copied) return;
    const id = setTimeout(() => setCopied(false), 2500);
    return () => clearTimeout(id);
  }, [copied]);
  const copy = async () => {
    const ok = await copyText(text);
    setCopied(ok);
    // Refused by the browser: leave the command selected, so ⌘C / Ctrl+C still works.
    if (!ok && code.current) window.getSelection()?.selectAllChildren(code.current);
  };
  return (
    <div className="command">
      <code ref={code}>{text}</code>
      <button type="button" className="chip" aria-label={`Copy: ${text}`} onClick={copy}>
        {copied ? "Copied ✓" : "Copy"}
      </button>
    </div>
  );
}
