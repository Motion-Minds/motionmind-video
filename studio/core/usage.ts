// What the agents in the Studio's chat used, one line per message in the store's .usage.jsonl: tokens and, where the agent says
// it, what they would cost at API prices. No text is kept. Credits of AI clips are in their version's params (core/generation.ts);
// Higgsfield generations also get a line here, so that a deleted or never saved one still counts for its project.
// An agent can write in the workspace, so what is read back is checked.
import fs from "node:fs";
import type { AgentId } from "./agent.ts";
import { isFile, listDirs, parseCampaign, VERSION, type Store } from "./store.ts";

export interface TurnUsage {
  /** Null when the agent does not say (Codex). */
  model: string | null;
  /** Everything it read, `cached` included. */
  input: number;
  /** The part of `input` that came from the cache, which is much cheaper. */
  cached: number;
  output: number;
  /** At API list prices; with a subscription nothing extra is paid. Null when unknown. */
  cost_usd: number | null;
}

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === "object" ? (v as Json) : {});
const count = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);

/** From Claude Code's "result". Its totals run on through a continued conversation, so only the per-message figures count. */
export function claudeUsage(result: Json): TurnUsage | null {
  const models = Object.entries(obj(result.model_usage_since_last_result)).map(([name, v]) => [name, obj(v)] as const);
  if (models.length) {
    const sum = (key: string) => models.reduce((n, [, m]) => n + count(m[key]), 0);
    const cached = sum("cacheReadInputTokens");
    return { model: models.map(([name]) => name).join(" + "), input: sum("inputTokens") + sum("cacheCreationInputTokens") + cached, cached, output: sum("outputTokens"), cost_usd: sum("costUSD") };
  }
  // An older version: the tokens of this message, without a price.
  const u = obj(result.usage);
  const cached = count(u.cache_read_input_tokens);
  const input = count(u.input_tokens) + count(u.cache_creation_input_tokens) + cached;
  return input ? { model: null, input, cached, output: count(u.output_tokens), cost_usd: null } : null;
}

/** From Codex's "turn.completed". For a continued conversation this is the total so far: addTurn takes the difference. */
export function codexUsage(turn: Json): TurnUsage | null {
  const u = obj(turn.usage);
  const input = count(u.input_tokens);
  return input ? { model: null, input, cached: count(u.cached_input_tokens), output: count(u.output_tokens), cost_usd: null } : null;
}

export interface UsageEntry extends TurnUsage {
  at: string;
  agent: AgentId;
  chat: string;
  /** `<brand>/<campaign>/<version>` of what the message made, else of the page it was about. */
  versions: string[];
  /** `<brand>/<campaign>` it counts for. */
  projects: string[];
}
/** `session` and `total` are only there to take the next difference. */
type Line = Omit<UsageEntry, "projects"> & { project?: string; session?: string; total?: [number, number, number] };

const FILE = ".usage.jsonl";

function versionRef(v: unknown): v is string {
  if (typeof v !== "string") return false;
  const [brand, campaign, version, more] = v.split("/");
  try {
    return more === undefined && VERSION.test(version ?? "") && Boolean(parseCampaign(`${brand}/${campaign}`));
  } catch {
    return false;
  }
}

const projectRef = (v: unknown): v is string => typeof v === "string" && versionRef(`${v}/v1`);
const projectOf = (ref: string) => ref.split("/").slice(0, 2).join("/");

function readJson(store: Store): Json[] {
  const file = store.path(FILE);
  if (!isFile(file)) return [];
  return fs.readFileSync(file, "utf8").split("\n").flatMap((text) => {
    try {
      return [obj(JSON.parse(text))];
    } catch {
      return [];
    }
  });
}

const append = (store: Store, line: object) => fs.appendFileSync(store.path(FILE), `${JSON.stringify(line)}\n`, { mode: 0o600 });

function readLines(store: Store): Line[] {
  return readJson(store).flatMap((l): Line[] => {
    const agent = (["claude", "codex"] as const).find((a) => a === l.agent);
    if (!agent || typeof l.at !== "string" || Number.isNaN(Date.parse(l.at))) return [];
    return [{
      at: l.at, agent, chat: String(l.chat ?? ""), versions: Array.isArray(l.versions) ? l.versions.filter(versionRef) : [],
      model: typeof l.model === "string" ? l.model.slice(0, 200) : null, input: count(l.input), cached: count(l.cached), output: count(l.output),
      cost_usd: typeof l.cost_usd === "number" ? count(l.cost_usd) : null,
      ...(projectRef(l.project) ? { project: l.project } : {}),
      ...(typeof l.session === "string" ? { session: l.session } : {}),
      ...(Array.isArray(l.total) ? { total: [count(l.total[0]), count(l.total[1]), count(l.total[2])] as [number, number, number] } : {}),
    }];
  });
}

export interface Turn {
  agent: AgentId;
  chat: string;
  session: string | null;
  /** The message continued a conversation the agent already had. */
  resumed: boolean;
  versions: string[];
  /** The project it was about, for a message that made nothing. */
  project?: string | null;
  usage: TurnUsage;
}

/** Write a message's use down; returns what this message alone used, or null when that cannot be told. */
export function addTurn(store: Store, t: Turn): TurnUsage | null {
  let usage: TurnUsage | null = t.usage;
  const total: [number, number, number] = [t.usage.input, t.usage.cached, t.usage.output];
  if (t.agent === "codex" && t.resumed) {
    const before = readLines(store).findLast((l) => l.agent === "codex" && l.session === t.session && l.total)?.total;
    // A lower total means the count started again. Without an earlier line it covers messages that were never written down.
    if (!before) usage = null;
    else if (total.every((n, i) => n >= before[i])) usage = { ...t.usage, input: total[0] - before[0], cached: total[1] - before[1], output: total[2] - before[2] };
  }
  const line = {
    at: new Date().toISOString(), agent: t.agent, chat: t.chat, versions: t.versions, ...(t.project ? { project: t.project } : {}),
    ...(usage ?? { model: null, input: 0, cached: 0, output: 0, cost_usd: null }),
    ...(t.agent === "codex" && t.session ? { session: t.session, total } : {}),
  } satisfies Line;
  append(store, line);
  return usage;
}

/**
 * Oldest first. Messages that made nothing yet (the brief, choosing a concept) count for the version the same conversation
 * made next, unless they were about another project. For their project, what the conversation was about before counts too.
 */
export function readUsage(store: Store): UsageEntry[] {
  const next = new Map<string, string[]>();
  const earlier = new Map<string, string[]>();
  return readLines(store)
    .reverse()
    .map(({ session: _session, total: _total, project, ...e }) => {
      if (e.versions.length) next.set(e.chat, e.versions);
      const versions = e.versions.length ? e.versions : (next.get(e.chat) ?? []).filter((v) => !project || projectOf(v) === project);
      return { ...e, versions, projects: versions.length ? [...new Set(versions.map(projectOf))] : project ? [project] : [] };
    })
    .reverse()
    .map((e) => {
      if (e.projects.length) earlier.set(e.chat, e.projects);
      return e.projects.length ? e : { ...e, projects: earlier.get(e.chat) ?? [] };
    })
    .filter((e) => e.input || e.output);
}

/** An AI clip and what it took. `version` is null when it was not saved, or deleted since. */
export interface ClipUse {
  at: string;
  project: string;
  version: string | null;
  model: string | null;
  credits: number | null;
  tokens: number | null;
  cost_usd: number | null;
}

/** Write a Higgsfield generation down for a project. A later line about the same one adds to it. */
export const addClip = (store: Store, c: { job: string; project: string; model: string; credits: number | null }) => append(store, { at: new Date().toISOString(), agent: "higgsfield", ...c });

/** Oldest first: the logged versions, and the generations that have none. */
export function readClips(store: Store): ClipUse[] {
  const amount = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
  const jobs = new Map<string, ClipUse>();
  for (const l of readJson(store)) {
    if (l.agent !== "higgsfield" || typeof l.job !== "string" || !projectRef(l.project) || typeof l.at !== "string" || Number.isNaN(Date.parse(l.at))) continue;
    const known = jobs.get(l.job);
    jobs.set(l.job, { at: known?.at ?? l.at, project: l.project, version: null, model: typeof l.model === "string" ? l.model.slice(0, 200) : null, credits: amount(l.credits) ?? known?.credits ?? null, tokens: null, cost_usd: null });
  }
  const logged = store.readRegistry().runs.flatMap((r): ClipUse[] => {
    const p = r.params;
    const job = typeof p.higgsfield_job === "string" ? jobs.get(p.higgsfield_job) : undefined;
    if (job) jobs.delete(p.higgsfield_job as string);
    const clip = { at: r.created_at, project: r.project, version: r.version, model: p.model ?? null, credits: amount(p.credits) ?? job?.credits ?? null, tokens: amount(p.tokens), cost_usd: amount(p.cost_usd) };
    return clip.credits === null && clip.tokens === null && clip.cost_usd === null ? [] : [clip];
  });
  return [...logged, ...jobs.values()].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

export interface ClipSum {
  clips: number;
  credits: number;
  tokens: number;
  cost_usd: number;
}

export function sumClips(list: ClipUse[]): ClipSum {
  const sum = (key: "credits" | "tokens" | "cost_usd") => Math.round(list.reduce((n, c) => n + (c[key] ?? 0), 0) * 10_000) / 10_000;
  return { clips: list.length, credits: sum("credits"), tokens: sum("tokens"), cost_usd: sum("cost_usd") };
}

/** Every version with a mark of its output, to see afterwards what a message made. A new stage or title is no new output. */
export function outputs(store: Store): Map<string, string> {
  const found = new Map<string, string>();
  for (const brand of listDirs(store.path("projects")))
    for (const campaign of listDirs(store.path("projects", brand)))
      for (const version of listDirs(store.path("projects", brand, campaign, "runs"))) found.set(`${brand}/${campaign}/${version}`, "");
  for (const r of store.readRegistry().runs) found.set(`${r.project}/${r.version}`, r.hashes?.mp4_sha256 ?? r.hashes?.images_sha256 ?? "");
  return found;
}

export const madeSince = (store: Store, before: Map<string, string>): string[] =>
  [...outputs(store)].filter(([ref, mark]) => versionRef(ref) && before.get(ref) !== mark).map(([ref]) => ref);

export interface UsageSum {
  messages: number;
  input: number;
  cached: number;
  output: number;
  /** Null when none of them has a price. */
  cost_usd: number | null;
}

export const sumUsage = (list: UsageEntry[]): UsageSum =>
  list.reduce<UsageSum>(
    (s, e) => ({ messages: s.messages + 1, input: s.input + e.input, cached: s.cached + e.cached, output: s.output + e.output, cost_usd: e.cost_usd === null ? s.cost_usd : (s.cost_usd ?? 0) + e.cost_usd }),
    { messages: 0, input: 0, cached: 0, output: 0, cost_usd: null },
  );
