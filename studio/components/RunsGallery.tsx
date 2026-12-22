"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useMemo } from "react";
import type { Category } from "@/lib/categories";
import { applyFilter, bucketOf, filterQuery, readFilter, STATUS_FILTERS, type GalleryFilter } from "@/lib/gallery";
import type { Stage } from "@/lib/hub";
import { GLOSSARY } from "@/lib/glossary";
import { StagePill } from "./StagePill";

export interface RunCard {
  key: string;
  href: string;
  project: string;
  version: string;
  title: string;
  stage: Stage | null;
  kind: Category | "empty";
  engine: string | null;
  mp4Url: string | null;
  imageUrl: string | null;
  aspect: string | null;
  spec: string | null;
  lufs: number | null;
  /** Loudness QA violations of a logged video (`qaIssues`); empty when it passes or has no measurements. */
  qaIssues: string[];
  /** Review verdict (runs/<v>/review.json) and how many comments are still open. */
  review: { status: "approved" | "changes_requested" | null; open: number };
}

/** `hideEmpty`: versions without output stay out of the unfiltered list (the overview pages count them in a KPI instead). */
export function RunsGallery({ runs, hideEmpty = false }: { runs: RunCard[]; hideEmpty?: boolean }) {
  const params = useSearchParams();
  const pathname = usePathname();
  const filter = readFilter(params);
  const projects = useMemo(() => [...new Set(runs.map((r) => r.project))], [runs]);
  const statuses = useMemo(() => STATUS_FILTERS.filter((s) => runs.some((r) => bucketOf(r) === s.id)), [runs]);
  const shown = applyFilter(runs, filter, hideEmpty);
  const href = (next: Partial<GalleryFilter>) => `${pathname}${filterQuery(params, next)}`;
  const chip = (on: boolean, to: Partial<GalleryFilter>, label: string, key?: string) => (
    <Link key={key ?? label} href={href(to)} replace scroll={false} className={`chip ${on ? "on" : ""}`} aria-current={on ? "true" : undefined}>
      {label}
    </Link>
  );
  const active = Boolean(filter.campaign || filter.stage);

  return (
    <>
      <div className="toolbar">
        {(projects.length > 1 || filter.campaign) && (
          <div className="chips" role="group" aria-label="Filter by campaign">
            {chip(!filter.campaign, { campaign: null }, "All campaigns")}
            {projects.map((p) => chip(filter.campaign === p, { campaign: p }, p, p))}
          </div>
        )}
        {(statuses.length > 1 || filter.stage) && (
          <div className="chips" role="group" aria-label="Filter by stage">
            {chip(!filter.stage, { stage: null }, "All")}
            {statuses.map((s) => chip(filter.stage === s.id, { stage: s.id }, s.label, s.id))}
          </div>
        )}
      </div>
      {shown.length === 0 ? (
        <div className="empty" data-tour="versions">
          {active ? "No versions match this filter. " : "No finished versions yet."}
          {active && (
            <Link href={href({ campaign: null, stage: null })} replace scroll={false} style={{ textDecoration: "underline" }}>
              Clear filters
            </Link>
          )}
        </div>
      ) : (
        <div className="grid cards" data-tour="versions">
          {shown.map((r) => (
            <Link key={r.key} href={r.href} className="run-card">
              <div className="thumb">
                {r.mp4Url ? (
                  <video
                    src={`${r.mp4Url}#t=1`}
                    muted
                    playsInline
                    preload="metadata"
                    onMouseEnter={(e) => void e.currentTarget.play().catch(() => {})}
                    onMouseLeave={(e) => e.currentTarget.pause()}
                  />
                ) : r.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={r.imageUrl} alt="" loading="lazy" />
                ) : (
                  <span className="muted small">no output yet</span>
                )}
                <div className="thumb-top">
                  {r.kind === "image" && !r.stage ? <span className="pill">image</span> : <StagePill stage={r.stage} />}
                  <span className="thumb-flags">
                    {r.qaIssues.length > 0 && (
                      <span className="pill pill-bad" title={r.qaIssues.join("\n")}>
                        QA ✗
                      </span>
                    )}
                    {r.review.status === "approved" ? (
                      <span className="pill pill-ok">✓ approved</span>
                    ) : r.review.status === "changes_requested" ? (
                      <span className="pill pill-warn">changes requested{r.review.open ? ` · ${r.review.open}` : ""}</span>
                    ) : r.review.open > 0 ? (
                      <span className="pill">{r.review.open} comment{r.review.open === 1 ? "" : "s"}</span>
                    ) : null}
                  </span>
                </div>
              </div>
              <div className="run-body">
                <span className="muted small mono">
                  {r.project} · {r.version}
                </span>
                <span className="run-title">{r.title}</span>
                <div className="run-meta">
                  {r.engine && <span className="pill wrap">{r.engine}</span>}
                  {r.spec && <span className="pill">{r.spec}</span>}
                  {r.lufs != null && <span className="pill" title={GLOSSARY.lufs}>{r.lufs} LUFS</span>}
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
