"use client";
import { useEffect, useLayoutEffect, useState } from "react";
import { linkedVersions } from "@/lib/answers";
import type { RunCard } from "./RunsGallery";

/** The versions an answer is about, to watch without looking for the link in the text. */
export function AnswerVersions({ text, onAsk, onShow }: { text: string; onAsk: (version: string) => void; onShow: () => void }) {
  const [cards, setCards] = useState<RunCard[]>([]);
  const query = linkedVersions(text).map((v) => `v=${encodeURIComponent(v)}`).join("&");
  useEffect(() => {
    if (!query) return setCards([]);
    let alive = true;
    fetch(`/api/versions?${query}`, { cache: "no-store" })
      .then((r) => r.json() as Promise<{ cards: RunCard[] }>)
      .then(({ cards }) => alive && setCards(cards))
      .catch(() => {}); // the link in the text still works
    return () => {
      alive = false;
    };
  }, [query]);
  // Only when they appear: onShow is a new function on every render.
  useLayoutEffect(() => {
    if (cards.length) onShow();
  }, [cards]);
  return cards.map((c) => {
    const watch = c.mp4Url ? "Watch" : "View";
    return (
      <div key={c.key} className="chat-version">
        {/* Plain links: the conversation opens them, as it does the ones in the text. */}
        <a href={c.href} className="chat-version-media" aria-label={`${watch} ${c.version}`}>
          {c.mp4Url ? (
            <video
              src={`${c.mp4Url}#t=1`}
              muted
              playsInline
              preload="metadata"
              onMouseEnter={(e) => void e.currentTarget.play().catch(() => {})}
              onMouseLeave={(e) => e.currentTarget.pause()}
            />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            c.imageUrl && <img src={c.imageUrl} alt="" loading="lazy" />
          )}
        </a>
        <div className="chat-version-body">
          <b>{c.title}</b>
          <span className="muted small mono">
            {c.project} · {c.version}
          </span>
          <span className="muted small">{c.spec}</span>
          <div className="inline-form">
            <a href={c.href} className="btn">
              {watch}
            </a>
            <button type="button" className="btn" onClick={() => onAsk(c.version)}>
              Ask for changes
            </button>
          </div>
        </div>
      </div>
    );
  });
}
