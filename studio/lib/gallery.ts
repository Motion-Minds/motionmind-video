// Gallery filters and order kept in the URL (?campaign=<brand>[/<campaign>]&stage=<bucket>&q=<words>&sort=<order>), so they survive a reload, the back
// button and a shared link. Pure module: used by the client gallery, the KPI tiles and unit tests.

import { parseRegistered } from "./compare.ts";

export type Bucket = "production" | "staging" | "archived" | "unlogged" | "empty";

/** Same buckets and names as the KPI tiles: "not logged" has output but no stage; "no output yet" has no files at all. */
export const STATUS_FILTERS: { id: Bucket; label: string }[] = [
  { id: "production", label: "Production" },
  { id: "staging", label: "Staging" },
  { id: "archived", label: "Archived" },
  { id: "unlogged", label: "Not logged" },
  { id: "empty", label: "No output yet" },
];

export const bucketOf = (r: { stage: string | null; kind: string }): Bucket =>
  r.kind === "empty" ? "empty" : ((r.stage as Bucket | null) ?? "unlogged");

export interface GalleryFilter {
  /** `<brand>/<campaign>`, or only `<brand>` for all of its campaigns. */
  campaign: string | null;
  /** Words to look for in the campaign, version and title. */
  q: string | null;
  stage: Bucket | null;
}

export type Sort = "stage" | "newest" | "oldest" | "changed" | "name";

/** "stage" is the order the server sends: production first, then newest changes. */
export const SORTS: { id: Sort; label: string }[] = [
  { id: "stage", label: "Sort by stage" },
  { id: "newest", label: "Newest first" },
  { id: "oldest", label: "Oldest first" },
  { id: "changed", label: "Recently changed" },
  { id: "name", label: "Name A–Z" },
];

export const asSort = (v: string | null): Sort | null => SORTS.find((s) => s.id === v)?.id ?? null;

/**
 * When a version was made, in ms: the earliest date known. The registry's date is when it was logged, which can be much
 * later; a copied folder gets a new creation date but keeps the date of its last change. 0 is a date the disk does not have.
 */
export function madeAt(logged: string | null, ...folder: number[]): number {
  const known = [logged ? parseRegistered(logged) : 0, ...folder].filter((ms) => ms > 0);
  return known.length ? Math.min(...known) : 0;
}

interface Sortable {
  title: string;
  created: { ms: number };
  changed: { ms: number };
}

/** A sorted copy; versions that are equal stay in the order they came in. */
export function sortRuns<T extends Sortable>(runs: T[], sort: Sort): T[] {
  const by: Record<Exclude<Sort, "stage">, (a: T, b: T) => number> = {
    newest: (a, b) => b.created.ms - a.created.ms,
    oldest: (a, b) => a.created.ms - b.created.ms,
    changed: (a, b) => b.changed.ms - a.changed.ms,
    name: (a, b) => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: "base" }),
  };
  return sort === "stage" ? runs : [...runs].sort(by[sort]);
}

/** The order the gallery shows: pinned versions first and, on the overview pages, archived ones last. */
export function arrange<T extends Sortable & { pinned: boolean; stage: string | null }>(runs: T[], sort: Sort, archivedLast: boolean): T[] {
  const rank = (r: T) => (r.pinned ? 0 : archivedLast && r.stage === "archived" ? 2 : 1);
  return [...sortRuns(runs, sort)].sort((a, b) => rank(a) - rank(b));
}

/** Unknown values are ignored rather than showing an empty gallery for a mistyped link. */
export function readFilter(params: URLSearchParams): GalleryFilter {
  const stage = params.get("stage");
  return {
    campaign: params.get("campaign") || null,
    q: params.get("q") || null,
    stage: STATUS_FILTERS.some((s) => s.id === stage) ? (stage as Bucket) : null,
  };
}

/** Query string for `next`, keeping every unrelated parameter of the current URL. "" when nothing remains. */
export function filterQuery(current: URLSearchParams, next: Partial<GalleryFilter & { sort: Sort | null }>): string {
  const q = new URLSearchParams(current);
  for (const [k, v] of Object.entries(next)) {
    if (v) q.set(k, v);
    else q.delete(k);
  }
  const s = q.toString();
  return s ? `?${s}` : "";
}

interface Filterable {
  project: string;
  stage: string | null;
  kind: string;
  version?: string;
  title?: string;
}

const brandOf = (project: string) => project.split("/")[0];

/** With `hideEmpty`, versions without output only show when the "No output yet" filter is chosen. */
export function applyFilter<T extends Filterable>(runs: T[], f: GalleryFilter, hideEmpty = false): T[] {
  const words = (f.q ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  return runs.filter((r) => {
    if (f.campaign && r.project !== f.campaign && brandOf(r.project) !== f.campaign) return false;
    const text = `${r.project} ${r.version ?? ""} ${r.title ?? ""}`.toLowerCase();
    if (!words.every((w) => text.includes(w))) return false;
    if (f.stage) return bucketOf(r) === f.stage;
    return !(hideEmpty && r.kind === "empty");
  });
}

export interface BrandGroup {
  brand: string;
  count: number;
  campaigns: { project: string; name: string; count: number }[];
}

/** Brands with their campaigns and how many versions each has, both by name: the options of the campaign filter. */
export function brandGroups(runs: { project: string }[]): BrandGroup[] {
  const counts = new Map<string, number>();
  for (const r of runs) counts.set(r.project, (counts.get(r.project) ?? 0) + 1);
  const groups = new Map<string, BrandGroup>();
  for (const [project, count] of [...counts].sort(([a], [b]) => a.localeCompare(b))) {
    const brand = brandOf(project);
    const group = groups.get(brand) ?? { brand, count: 0, campaigns: [] };
    group.count += count;
    group.campaigns.push({ project, name: project.slice(brand.length + 1), count });
    groups.set(brand, group);
  }
  return [...groups.values()];
}
