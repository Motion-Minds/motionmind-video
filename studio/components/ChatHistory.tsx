"use client";
import { useEffect, useState } from "react";
import type { ChatSummary } from "@/core/chats";

const when = (iso: string) => {
  const d = new Date(iso);
  const today = d.toDateString() === new Date().toDateString();
  return today ? d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : d.toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" });
};

/** Saved chats, newest first. `limit` shows the last few on an empty chat. */
export function ChatHistory({ limit, labels, onOpen, onDelete }: { limit?: number; labels: Record<string, string>; onOpen: (id: string) => void; onDelete: (id: string) => Promise<boolean> }) {
  const [chats, setChats] = useState<ChatSummary[] | "failed" | null>(null);
  /** Deleting cannot be undone, so it takes a second press on the same button. */
  const [asking, setAsking] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    fetch("/api/agent/history", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<ChatSummary[]>) : Promise.reject(new Error(String(r.status)))))
      .then((c) => alive && setChats(c))
      .catch(() => alive && setChats("failed"));
    return () => {
      alive = false;
    };
  }, []);

  if (chats === null) return null;
  if (chats === "failed") return limit ? null : <p className="muted small">The history could not be loaded. Close and open it to try again.</p>;
  if (!chats.length) return limit ? null : <p className="muted small">No earlier chats yet. They are saved here by themselves.</p>;
  return (
    <ul className="chat-list" aria-label="Earlier chats">
      {chats.slice(0, limit).map((c) => (
        <li key={c.id}>
          <button type="button" className="chat-open" onClick={() => onOpen(c.id)}>
            <span>{c.title}</span>
            <span className="muted small">
              {labels[c.agent] ?? c.agent} · {when(c.updated_at)}
            </span>
          </button>
          {!limit && (
            <button
              type="button"
              className={`chip ${asking === c.id ? "danger" : ""}`}
              aria-label={asking === c.id ? `Delete “${c.title}” for good` : `Delete “${c.title}”`}
              onBlur={() => setAsking(null)}
              onClick={async () => {
                if (asking !== c.id) return setAsking(c.id);
                if (await onDelete(c.id)) setChats((old) => (Array.isArray(old) ? old.filter((o) => o.id !== c.id) : old));
              }}
            >
              {asking === c.id ? "Delete?" : "✕"}
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
