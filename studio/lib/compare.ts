// Compare page logic (no node imports: shared by the server page, the client view and unit tests).

export interface CompareRun {
  dir: string;
  /** "<brand>/<campaign>" */
  project: string;
  version: string;
  /** Leading number of the version (v12-x → 12); breaks ties between runs logged in the same minute. */
  versionNumber: number;
  aspect: string | null;
  /** When the run was logged (registry created_at), else when its folder last changed; ms since epoch. */
  registeredAt: number;
  /** "YYYY-MM-DD HH:mm" shown next to the run. */
  registeredLabel: string;
  stage: string;
  mp4Url: string;
  title?: string;
  /** Loudness QA violations of a logged video; null when there is nothing measured. */
  qaIssues?: string[] | null;
  /** Logged frame rate; the frame-step shortcuts fall back to 30 when it is unknown. */
  fps?: number | null;
  fields: Record<string, string>;
}

/** Whether a field was recorded; "—" stands for one that was not. */
export const known = (v: string | undefined): v is string => Boolean(v) && v !== "—";

/** What a card says about its version: the main facts, without the ones nobody recorded. The table below has every field. */
export function cardDetails(fields: Record<string, string>): [string, string][] {
  const join = (...parts: (string | false)[]) => parts.filter(Boolean).join(" · ");
  const { Resolution, FPS, LUFS, "True peak": peak, "Size (MB)": size } = fields;
  const list: [string, string | undefined][] = [
    ["Format", join(known(Resolution) && Resolution, known(FPS) && `${FPS} fps`)],
    ["Duration", fields.Duration],
    ["Loudness", known(LUFS) ? (LUFS === "no audio" ? LUFS : join(`${LUFS} LUFS`, known(peak) && `TP ${peak}`)) : undefined],
    ["Size", known(size) ? `${size} MB` : undefined],
    ...["Concept", "Hook", "CTA", "Model", "Cost", "Credits", "Logged"].map((k): [string, string | undefined] => [k, fields[k]]),
  ];
  return list.filter((f): f is [string, string] => known(f[1]));
}

/** Where "Play both" starts: at the shared position, or from the start when that is the end of the longest video. */
export const startAt = (time: number, durations: number[]): number => (time >= Math.max(0, ...durations) - 0.05 ? 0 : time);

/** Registry stamps are local "YYYY-MM-DD HH:mm"; folder times are ISO. Both become ms since epoch (0 if unreadable). */
export function parseRegistered(value: string): number {
  const ms = Date.parse(/^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(value) ? value.replace(" ", "T") : value);
  return Number.isNaN(ms) ? 0 : ms;
}

const newestFirst = (a: CompareRun, b: CompareRun) => b.registeredAt - a.registeredAt || b.versionNumber - a.versionNumber;

/** Campaigns ordered by their latest registered run, runs newest first within each: what the pickers list. */
export function groupByCampaign(runs: readonly CompareRun[]): { project: string; runs: CompareRun[] }[] {
  const groups = new Map<string, CompareRun[]>();
  for (const run of [...runs].sort(newestFirst)) groups.set(run.project, [...(groups.get(run.project) ?? []), run]);
  return [...groups].map(([project, list]) => ({ project, runs: list }));
}

/**
 * Candidates for B once A is chosen, best first. Only A's campaign; the same aspect ratio before other ratios. Within
 * those, the versions registered before A come first, newest first (so the top pick is A's previous version: what A
 * changed), then the later ones, oldest first.
 */
export function suggestionsFor(a: CompareRun, runs: readonly CompareRun[]): CompareRun[] {
  const earlier = (r: CompareRun) => r.registeredAt < a.registeredAt || (r.registeredAt === a.registeredAt && r.versionNumber < a.versionNumber);
  return runs
    .filter((r) => r.project === a.project && r.dir !== a.dir)
    .sort((x, y) => {
      const rank = Number(x.aspect !== a.aspect) - Number(y.aspect !== a.aspect) || Number(!earlier(x)) - Number(!earlier(y));
      if (rank) return rank;
      return earlier(x) ? newestFirst(x, y) : newestFirst(y, x);
    });
}
