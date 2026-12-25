"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { filterQuery, readFilter, type Bucket } from "@/lib/gallery";

export interface Kpi {
  label: string;
  value: React.ReactNode;
  /** Clicking filters the gallery below to this bucket (clicking again clears it). */
  stage?: Bucket;
  /** Clicking goes to another page instead (e.g. Video → /video). */
  href?: string;
  /** Clicking shows everything: clears the gallery filters. */
  all?: boolean;
}

/** KPI tiles that double as shortcuts: a count is one click from the list it counts. */
export function KpiTiles({ kpis }: { kpis: Kpi[] }) {
  const params = useSearchParams();
  const pathname = usePathname();
  const filter = readFilter(params);
  return (
    <div className="kpis">
      {kpis.map((k) => {
        const body = (
          <>
            <div className="kpi-val">{k.value}</div>
            <div className="kpi-lbl">{k.label}</div>
          </>
        );
        const on = k.stage ? filter.stage === k.stage && !filter.campaign && !filter.q : k.all ? !filter.stage && !filter.campaign && !filter.q : false;
        // Counts cover every campaign, so a stage tile also clears the campaign and search: the list then matches the number.
        const to = k.href ?? (k.stage ? `${pathname}${filterQuery(params, { stage: on ? null : k.stage, campaign: null, q: null })}` : k.all ? `${pathname}${filterQuery(params, { stage: null, campaign: null, q: null })}` : null);
        if (!to) return <div key={k.label} className="kpi">{body}</div>;
        return (
          <Link key={k.label} href={to} replace={!k.href} scroll={!!k.href} className={`kpi kpi-link ${on ? "on" : ""}`} aria-current={on ? "true" : undefined} title={k.href ? `Open ${k.label}` : on ? "Show all again" : `Show only: ${k.label}`}>
            {body}
          </Link>
        );
      })}
    </div>
  );
}
