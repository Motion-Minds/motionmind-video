"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Category } from "@/lib/categories";
import { applyFilter, arrange, asSort, brandGroups, bucketOf, filterQuery, readFilter, SORTS, STATUS_FILTERS, type GalleryFilter, type Sort } from "@/lib/gallery";
import type { Stage } from "@/lib/hub";
import { GLOSSARY } from "@/lib/glossary";
import { openAgent, recall, remember, useAgentSince, useElapsed } from "./agent-client";
import { CardTools } from "./CardTools";
import { StagePill } from "./StagePill";

export interface RunCard {
  key: string;
  /** null when the version is not logged. */
  runId: string | null;
  pinned: boolean;
  href: string;
  project: string;
  version: string;
  /** `label` is "YYYY-MM-DD HH:mm" in this computer's time. */
  created: { ms: number; label: string };
  changed: { ms: number; label: string };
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

/** Stands where the next version will appear while the agent works; opens the chat. */
function WorkingCard({ since }: { since: number }) {
  const elapsed = useElapsed(since);
  return (
    <button type="button" className="run-card working-card" onClick={() => openAgent()}>
      <span className="thumb">
        <span className="spinner" aria-hidden />
      </span>
      <span className="run-body">
        <span className="run-title">Agent working · {elapsed}</span>
        <span className="muted small">What it makes appears here. Show the chat</span>
      </span>
    </button>
  );
}

const SORT_KEY = "motionmind.sort";

/** Fewer versions than this are quicker to look at than to search. */
const SEARCH_FROM = 9;

/** Search text that follows typing at once and reaches the URL a moment later; a change from outside (a link) wins. */
function useSearch(urlQ: string, write: (q: string) => void) {
  const [q, setQ] = useState(urlQ);
  const [seen, setSeen] = useState(urlQ);
  const [sent, setSent] = useState(urlQ);
  if (urlQ !== seen) {
    setSeen(urlQ);
    setSent(urlQ);
    if (urlQ !== sent) setQ(urlQ);
  }
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const change = (value: string) => {
    setQ(value);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const next = value.trim() ? value : "";
      setSent(next);
      write(next);
    }, 300);
  };
  return [q, change] as const;
}

/**
 * `overview`: a page over all campaigns. Its versions can be sorted, and those without output stay out of the unfiltered
 * list (the "No output yet" filter shows them). `trash`: how many deleted versions there are to go back to.
 */
export function RunsGallery({ runs, overview = false, showAgent = false, trash = 0 }: { runs: RunCard[]; overview?: boolean; showAgent?: boolean; trash?: number }) {
  const since = useAgentSince();
  const params = useSearchParams();
  const pathname = usePathname();
  const url = readFilter(params);
  const href = (next: Partial<GalleryFilter>) => `${pathname}${filterQuery(params, next)}`;
  // The list is filtered here, so the URL changes without asking the server for the page again.
  const go = (next: Partial<GalleryFilter & { sort: Sort | null }>) =>
    window.history.replaceState(null, "", `${window.location.pathname}${filterQuery(new URLSearchParams(window.location.search), next)}`);
  const [q, setQ] = useSearch(url.q ?? "", (value) => go({ q: value || null }));
  const filter = { ...url, q: q || null };
  // The last order picked holds on every overview page; one in the URL (a shared link) comes first.
  const [saved, setSaved] = useState<Sort | null>(null);
  useLayoutEffect(() => setSaved(asSort(recall(SORT_KEY))), []);
  const sort = overview ? (asSort(params.get("sort")) ?? saved ?? "stage") : "stage";
  const pickSort = (next: Sort) => {
    remember(SORT_KEY, next);
    setSaved(next);
    go({ sort: next === "stage" ? null : next });
  };
  const date = sort === "changed" ? "changed" : sort === "newest" || sort === "oldest" ? "created" : null;

  const projects = useMemo(() => new Set(runs.map((r) => r.project)), [runs]);
  const statuses = useMemo(() => STATUS_FILTERS.filter((s) => runs.some((r) => bucketOf(r) === s.id)), [runs]);
  const shown = arrange(applyFilter(runs, filter, overview), sort, overview);
  // Each filter counts what it would show together with the others.
  const groups = brandGroups(applyFilter(runs, { ...filter, campaign: null }, overview));
  const count = (stage: GalleryFilter["stage"]) => applyFilter(runs, { ...filter, stage }, overview).length;
  const listed = groups.some((g) => g.brand === filter.campaign || g.campaigns.some((c) => c.project === filter.campaign));
  const chip = (stage: GalleryFilter["stage"], label: string) => (
    <Link key={label} href={href({ stage })} replace scroll={false} className={`chip ${filter.stage === stage ? "on" : ""}`} aria-current={filter.stage === stage ? "true" : undefined}>
      {label} <span className="chip-count">{count(stage)}</span>
    </Link>
  );
  const active = Boolean(filter.campaign || filter.stage || filter.q);
  const working = showAgent && !active ? since : null;

  return (
    <>
      <div className="toolbar filters">
        {(runs.length >= SEARCH_FROM || filter.q) && (
          <input type="search" className="filter-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search versions" aria-label="Search versions" />
        )}
        {(projects.size > 1 || filter.campaign) && (
          <select className="filter-campaign" value={filter.campaign ?? ""} onChange={(e) => go({ campaign: e.target.value || null })} aria-label="Filter by campaign">
            <option value="">All campaigns</option>
            {filter.campaign && !listed && <option value={filter.campaign}>{filter.campaign} (0)</option>}
            {groups.map((g) => (
              <optgroup key={g.brand} label={g.brand}>
                {(g.campaigns.length > 1 || filter.campaign === g.brand) && (
                  <option value={g.brand}>
                    All of {g.brand} ({g.count})
                  </option>
                )}
                {g.campaigns.map((c) => (
                  <option key={c.project} value={c.project}>
                    {c.name} ({c.count})
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        )}
        {(statuses.length > 1 || filter.stage) && (
          <div className="chips" role="group" aria-label="Filter by stage">
            {chip(null, "All")}
            {statuses.map((s) => chip(s.id, s.label))}
          </div>
        )}
        {overview && runs.length > 1 && (
          <select className="filter-sort" value={sort} onChange={(e) => pickSort(e.target.value as Sort)} aria-label="Sort versions">
            {SORTS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        )}
      </div>
      {shown.length === 0 && working === null ? (
        <div className="empty" data-tour="versions">
          {active ? "No versions match this filter. " : "No finished versions yet."}
          {active && (
            <Link href={href({ campaign: null, stage: null, q: null })} replace scroll={false} style={{ textDecoration: "underline" }}>
              Clear filters
            </Link>
          )}
        </div>
      ) : (
        <div className="grid cards" data-tour="versions">
          {working !== null && <WorkingCard since={working} />}
          {shown.map((r) => (
            <div key={r.key} className="card-wrap">
              <Link href={r.href} className="run-card">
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
                  {date && <span className="muted small">{`${date === "changed" ? "Changed" : "Created"} ${r[date].label}`}</span>}
                  <div className="run-meta">
                    {r.engine && <span className="pill wrap">{r.engine}</span>}
                    {r.spec && <span className="pill">{r.spec}</span>}
                    {r.lufs != null && <span className="pill" title={GLOSSARY.lufs}>{r.lufs} LUFS</span>}
                  </div>
                </div>
              </Link>
              <CardTools project={r.project} version={r.version} runId={r.runId} stage={r.stage} pinned={r.pinned} />
            </div>
          ))}
        </div>
      )}
      {trash > 0 && (
        <p className="muted small trash-link">
          <Link href="/trash" className="link">
            Trash ({trash})
          </Link>
        </p>
      )}
    </>
  );
}
