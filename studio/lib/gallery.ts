// Gallery filters kept in the URL (?campaign=<brand/campaign>&stage=<bucket>), so they survive a reload, the back
// button and a shared link. Pure module: used by the client gallery, the KPI tiles and unit tests.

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
  campaign: string | null;
  stage: Bucket | null;
}

/** Unknown values are ignored rather than showing an empty gallery for a mistyped link. */
export function readFilter(params: URLSearchParams): GalleryFilter {
  const stage = params.get("stage");
  return {
    campaign: params.get("campaign") || null,
    stage: STATUS_FILTERS.some((s) => s.id === stage) ? (stage as Bucket) : null,
  };
}

/** Query string for `next`, keeping every unrelated parameter of the current URL. "" when nothing remains. */
export function filterQuery(current: URLSearchParams, next: Partial<GalleryFilter>): string {
  const q = new URLSearchParams(current);
  for (const [k, v] of Object.entries(next)) {
    if (v) q.set(k, v);
    else q.delete(k);
  }
  const s = q.toString();
  return s ? `?${s}` : "";
}

/** With `hideEmpty`, versions without output only show when the "No output yet" filter is chosen. */
export function applyFilter<T extends { project: string; stage: string | null; kind: string }>(runs: T[], f: GalleryFilter, hideEmpty = false): T[] {
  return runs.filter((r) => {
    if (f.campaign && r.project !== f.campaign) return false;
    if (f.stage) return bucketOf(r) === f.stage;
    return !(hideEmpty && r.kind === "empty");
  });
}
