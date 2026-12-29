"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { CATEGORIES, type Category } from "@/lib/categories";
import type { AutologStatus } from "@/core/store";
import { AskButton, ImportButton } from "./AskButton";
import { openAgent } from "./agent-client";
import { AutologBadge } from "./AutologStatus";
import { BrandMark } from "./BrandMark";
import { startTour } from "./Tour";

const ICONS: Record<string, React.ReactNode> = {
  video: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="3" />
      <path d="M10 9.5v5l4.5-2.5z" fill="currentColor" stroke="none" />
    </>
  ),
  image: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="3" />
      <circle cx="9" cy="9.5" r="1.8" />
      <path d="M3.5 17l5-5 4 4 2.5-2.5 5.5 5" />
    </>
  ),
  all: (
    <>
      <rect x="4" y="4" width="7" height="7" rx="1.5" />
      <rect x="13" y="4" width="7" height="7" rx="1.5" />
      <rect x="4" y="13" width="7" height="7" rx="1.5" />
      <rect x="13" y="13" width="7" height="7" rx="1.5" />
    </>
  ),
  campaigns: <path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" />,
  compare: (
    <>
      <rect x="3" y="5" width="8" height="14" rx="2" />
      <rect x="13" y="5" width="8" height="14" rx="2" />
    </>
  ),
  docs: <path d="M5 4.5h9l5 5v10a1.5 1.5 0 0 1-1.5 1.5h-12A1.5 1.5 0 0 1 4 19.5v-13.5a1.5 1.5 0 0 1 1-1.5zM14 4.5v5h5M8 13h8M8 16.5h5" />,
  open: <path d="M4 6.5h16M4 12h16M4 17.5h16" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  tour: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M15.5 8.5l-2 5-5 2 2-5z" />
    </>
  ),
  agent: <path d="M4 6.5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-6.5L7 20v-3.5H6a2 2 0 0 1-2-2zM8.5 10.5h7" />,
  settings: (
    <>
      <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
      <circle cx="15" cy="7" r="2" />
      <circle cx="9" cy="17" r="2" />
    </>
  ),
  import: <path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M4 19.5h16" />,
  usage: <path d="M4 20V11M10 20V4M16 20v-6M21 20H3" />,
  higgsfield: <path d="M4 17c3-9 5-9 8-3s5 6 8-7M4 20.5h16" />,
  starter: <path d="M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9zM18 15l.9 2.1L21 18l-2.1.9L18 21l-.9-2.1L15 18l2.1-.9z" />,
};

function Icon({ name }: { name: string }) {
  return (
    <svg className="side-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {ICONS[name]}
    </svg>
  );
}

export interface SidebarProps {
  counts: Record<Category | "all" | "campaigns", number>;
  /** Category per run page path (`/r/<brand>/<campaign>/<version>`), so a run highlights the category it belongs to. */
  runCategories: Record<string, Category>;
  /** Server snapshot of the autolog heartbeat; the badge polls for changes. */
  autolog: AutologStatus & { tracked: number };
}

/** Same width as the media query for the narrow layout in globals.css. */
const NARROW = "(max-width: 900px)";

/** On a narrow screen this is a strip of icons that opens over the page, with the names; there `hint` names an icon. */
export function Sidebar({ counts, runCategories, autolog }: SidebarProps) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const media = window.matchMedia(NARROW);
    const update = () => {
      setNarrow(media.matches);
      if (!media.matches) setOpen(false);
    };
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  const hint = (label: string) => (narrow && !open ? label : undefined);
  const runCategory = pathname.startsWith("/r/") ? (runCategories[decodeURI(pathname)] ?? null) : null;
  const section: string | null =
    runCategory ??
    (pathname === "/" || pathname === "/trash" || pathname.startsWith("/r/")
      ? "all"
      : pathname.startsWith("/campaigns") || pathname.startsWith("/c/")
        ? "campaigns"
        : (CATEGORIES.find((c) => pathname.startsWith(c.href))?.id ??
          ["compare", "docs", "starter", "higgsfield", "usage", "settings"].find((s) => pathname.startsWith(`/${s}`)) ??
          null));

  const item = (id: string, href: string, label: string, count?: number) => (
    <Link key={id} href={href} title={hint(label)} className={`side-link ${section === id ? "active" : ""}`}>
      <Icon name={id} />
      <span className="side-text">{label}</span>
      {count != null && <span className="side-count">{count}</span>}
    </Link>
  );

  return (
    <>
      {open && <div className="side-shade" onClick={() => setOpen(false)} aria-hidden />}
      <aside
        id="sidebar"
        className={`sidebar ${open ? "open" : ""}`}
        // Choosing anything in it closes it again.
        onClick={(e) => (e.target as Element).closest("a, button:not(.side-toggle)") && setOpen(false)}
      >
        <button type="button" className="side-link side-toggle" aria-expanded={open} aria-controls="sidebar" title={hint("Open menu")} onClick={() => setOpen(!open)}>
          <Icon name={open ? "close" : "open"} />
          <span className="side-text">{open ? "Close menu" : "Open menu"}</span>
        </button>
        <Link href="/" className="lockup" title={hint("MotionMind Studio")}>
          <BrandMark className="lockup-mark" size={40} />
          <span className="side-text">
            <span className="lockup-title">
              Motion<b>Mind</b>
            </span>
            <br />
            <span className="lockup-sub">Studio · version tracking</span>
          </span>
        </Link>

        <AskButton data-tour="new" className="btn primary side-cta" title={hint("New video")}>
          <span aria-hidden>+</span> <span className="side-text">New video</span>
        </AskButton>

        <nav className="side-nav">
          <div className="side-group">
            <span className="side-label">Categories</span>
            {CATEGORIES.map((c) => item(c.id, c.href, c.label, counts[c.id]))}
          </div>
          <div className="side-group">
            <span className="side-label">Workspace</span>
            <button type="button" className="side-link" data-tour="agent" title={hint("Chat with agent")} onClick={() => openAgent()}>
              <Icon name="agent" />
              <span className="side-text">Chat with agent</span>
            </button>
            <ImportButton className="side-link" title={hint("Import")}>
              <Icon name="import" />
              <span className="side-text">Import</span>
            </ImportButton>
            {item("starter", "/starter", "Starter kit")}
            {item("higgsfield", "/higgsfield", "Higgsfield")}
            {item("all", "/", "All versions", counts.all)}
            {item("campaigns", "/campaigns", "Campaigns", counts.campaigns)}
            {item("compare", "/compare", "Compare video")}
            {item("usage", "/usage", "Usage")}
          </div>
          <div className="side-group">
            <span className="side-label">Reference</span>
            {item("docs", "/docs", "Docs")}
            {item("settings", "/settings", "Settings")}
            <button type="button" className="side-link" data-tour="tour" title={hint("Take the tour")} onClick={startTour}>
              <Icon name="tour" />
              <span className="side-text">Take the tour</span>
            </button>
          </div>
        </nav>
        <AutologBadge initial={autolog} />
      </aside>
    </>
  );
}
