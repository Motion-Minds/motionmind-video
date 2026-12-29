"use client";
import { useEffect, useState } from "react";
import { isMac, openAsk, openImport } from "./agent-client";

/** Opens the popup that asks what to make. */
export function AskButton({ children, ...rest }: React.ComponentProps<"button">) {
  return (
    <button type="button" {...rest} onClick={openAsk}>
      {children}
    </button>
  );
}

/** Opens the popup that takes in finished work. */
export function ImportButton({ children, ...rest }: React.ComponentProps<"button">) {
  return (
    <button type="button" {...rest} onClick={openImport}>
      {children}
    </button>
  );
}

/** The home page's way in: looks like a field, opens the popup. A file dragged onto it opens the popup to drop it in. */
export function AskField() {
  const [keys, setKeys] = useState("");
  useEffect(() => setKeys(isMac() ? "⌘K" : "Ctrl K"), []);
  return (
    <AskButton className="ask-field" onDragEnter={(e) => e.dataTransfer.types.includes("Files") && openAsk()}>
      <span>A 15-second promo for my cafe opening on Saturday…</span>
      {keys && <kbd aria-hidden>{keys}</kbd>}
    </AskButton>
  );
}
