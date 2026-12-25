"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { findProjects, shortName, shortVersion, type Project } from "@/lib/projects";
import { when } from "./ChatHistory";
import { Icon } from "./Icon";

let known: Project[] | null = null;
/** The projects of this workspace, asked again each time `active` turns on; until the answer is there, the ones from before. */
export function useProjects(active: boolean): Project[] | "failed" | null {
  const [projects, setProjects] = useState<Project[] | "failed" | null>(known);
  useEffect(() => {
    if (!active) return;
    let alive = true;
    fetch("/api/projects", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<{ projects: Project[] }>) : Promise.reject(new Error(String(r.status)))))
      .then((found) => {
        known = found.projects;
        if (alive) setProjects(known);
      })
      .catch(() => alive && setProjects((old) => old ?? "failed"));
    return () => {
      alive = false;
    };
  }, [active]);
  return projects;
}

function Picture({ project: p }: { project: Project }) {
  if (p.mp4Url) return <video src={`${p.mp4Url}#t=1`} muted playsInline preload="metadata" />;
  // eslint-disable-next-line @next/next/no-img-element
  return p.imageUrl ? <img src={p.imageUrl} alt="" loading="lazy" /> : <Icon name="folder" />;
}

const RECENT = 3;

/** Start something new, or go on with one of the last projects: they are recognised by their picture. */
export function ProjectStrip({ projects, picked, onPick, onAll }: { projects: Project[] | null; picked: Project | null; onPick: (project: Project | null) => void; onAll: () => void }) {
  // One picked from the full list comes first, so what is chosen is always in sight.
  const last = (projects ?? []).slice(0, RECENT);
  const shown = !picked || last.some((p) => p.campaign === picked.campaign) ? last : [picked, ...last.slice(0, RECENT - 1)];
  return (
    <div className="project-strip">
      <div className="project-tiles" role="group" aria-label="What is it about?">
        <button type="button" className="project-tile" aria-pressed={!picked} onClick={() => onPick(null)}>
          <span className="tile-media new">
            <Icon name="plus" />
          </span>
          <b>New video</b>
        </button>
        {projects === null && Array.from({ length: RECENT }, (_, i) => <span key={i} className="project-tile" aria-hidden><span className="tile-media" /></span>)}
        {shown.map((p) => (
          <button key={p.campaign} type="button" className="project-tile" aria-pressed={picked?.campaign === p.campaign} title={p.campaign} onClick={() => onPick(p)}>
            <span className="tile-media">
              <Picture project={p} />
            </span>
            <span>{shortName(p)}</span>
            <span className="muted small">{p.from ? shortVersion(p.from) : "empty"}</span>
          </button>
        ))}
      </div>
      {projects && projects.length > 0 && (
        <button type="button" className="quiet" aria-haspopup="dialog" onClick={onAll}>
          {projects.length > RECENT ? `All ${projects.length} projects` : "Find a project"}
          <Icon name="next" />
        </button>
      )}
    </div>
  );
}

/** The project a message is about, above the text. */
export function ProjectChip({ project, onRemove }: { project: Project; onRemove: () => void }) {
  return (
    <span className="project-chip">
      <span>
        <b>{project.campaign}</b>
        {project.from && ` · from ${project.from}`}
      </span>
      <button type="button" onClick={onRemove} aria-label={`Do not use ${project.campaign}`}>
        ✕
      </button>
    </span>
  );
}

/** Pick a project of this workspace. A dialog of its own over the agent window. Rendered only while it is open. */
export function ProjectPicker({ onPick, onClose }: { onPick: (project: Project) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const projects = useProjects(true);
  const [query, setQuery] = useState("");
  const leave = useRef(onClose);
  leave.current = onClose;

  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    // Not on a phone, where the keyboard would cover the list.
    if (matchMedia("(pointer: fine)").matches) el.querySelector("input")?.focus();
    // When the window under it closes, an open modal inside would leave the page unusable.
    const under = el.parentElement?.closest("dialog");
    const close = () => leave.current();
    under?.addEventListener("close", close);
    return () => {
      under?.removeEventListener("close", close);
      el.close(); // gives the focus back
    };
  }, []);

  const shown = Array.isArray(projects) ? findProjects(projects, query) : [];
  return (
    <dialog
      ref={dialog}
      className="project-picker"
      aria-label="Use an existing project"
      // Escape and clicks are for this dialog only, not for the window under it.
      onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), e.preventDefault(), onClose())}
      onCancel={(e) => (e.stopPropagation(), e.preventDefault(), onClose())}
      onPointerDown={(e) => (e.stopPropagation(), e.target === e.currentTarget && onClose())}
    >
      <div className="project-body">
        <header>
          <h2>Use an existing project</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close the list">
            <Icon name="close" />
          </button>
        </header>
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search projects…" aria-label="Search projects" />
        <div className="project-list" aria-busy={projects === null}>
          {projects === null && <p className="muted small">Loading…</p>}
          {projects === "failed" && <p className="muted small">The projects could not be loaded. Close this and try again.</p>}
          {Array.isArray(projects) && !shown.length && <p className="muted small">{projects.length ? "No project matches your search." : "No projects yet. Describe a new video to start one."}</p>}
          {shown.map((p) => (
            <button key={p.campaign} type="button" className="project-item" onClick={() => onPick(p)}>
              <span className="project-media" aria-hidden>
                <Picture project={p} />
              </span>
              <span className="project-text">
                <b>{p.campaign}</b>
                <span className="muted small">{p.from ? `Latest: ${p.title === p.from ? p.from : `${p.title} (${p.from})`}` : "No finished version yet"}</span>
                <span className="muted small">
                  {p.versions} version{p.versions === 1 ? "" : "s"}
                  {p.changedMs > 0 && ` · ${when(new Date(p.changedMs).toISOString())}`}
                </span>
              </span>
            </button>
          ))}
        </div>
        <p className="ask-ways small">
          Not in the list? <Link href="/new?mode=track">Track a folder</Link> · <Link href="/new?mode=import">Copy it in</Link> · <Link href="/new?mode=create">Start empty</Link>
        </p>
      </div>
    </dialog>
  );
}
