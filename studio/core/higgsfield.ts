// Higgsfield through its official CLI (@higgsfield/cli), which uses the user's own subscription. Signing in and its token stay
// with that CLI: MotionMind never sees them.
//
// Generating spends credits, so only the Studio's button does it, after showing the price. There is no `motionmind` command
// for it on purpose: the agent chat may run every `motionmind` command without asking (core/agent.ts).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream } from "node:stream/web";
import { findProgram } from "./agent.ts";
import { generationParams } from "./generation.ts";
import { fieldsOf, isRunning, JOB_ID, missingFields, START_IMAGE, takesStartImage, type HfModel, type HfValues } from "./higgsfield-form.ts";
import { run } from "./media.ts";
import { versionName } from "./naming.ts";
import { logImages, logVideo, type Result } from "./runs.ts";
import { isFile, nextVersionNumber, parseCampaign, UserError, type Store } from "./store.ts";
import { addClip } from "./usage.ts";

export const INSTALL = "npm install -g @higgsfield/cli";
export const SIGN_IN = "higgsfield auth login";

/** npm's shim on Windows is a .cmd, which needs a shell; the real program is in the package next to it. */
function program(): string | null {
  const found = findProgram("higgsfield");
  if (found || process.platform !== "win32") return found;
  const dirs = (process.env.PATH ?? "").split(path.delimiter).filter(Boolean);
  return dirs.map((d) => path.join(d, "node_modules", "@higgsfield", "cli", "vendor", "hf.exe")).find(isFile) ?? null;
}

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {});
const list = (v: unknown): Json[] => (Array.isArray(v) ? v.map(obj) : []);
const str = (v: unknown): string => (typeof v === "string" ? v : "");

class HiggsfieldError extends UserError {}

async function hf(args: string[], timeout = 60_000): Promise<unknown> {
  const file = program();
  if (!file) throw new HiggsfieldError(`The Higgsfield CLI is not installed. Run: ${INSTALL}`);
  let stdout: string;
  try {
    ({ stdout } = await run(file, [...args, "--json", "--no-color"], { timeout, maxBuffer: 32 * 1024 * 1024, encoding: "utf8" }));
  } catch (err) {
    const e = err as { stderr?: string; killed?: boolean; message: string };
    if (e.killed) throw new HiggsfieldError("Higgsfield did not answer in time.");
    const said = (e.stderr ?? "").trim() || e.message;
    // Its hints name commands to run in a terminal; the page has its own.
    throw new HiggsfieldError(said.replace(/^Error:\s*/, "").replace(/\n?Hint:[\s\S]*$/, "").trim() || "Higgsfield refused the request.", { cause: said });
  }
  try {
    return JSON.parse(stdout);
  } catch {
    throw new HiggsfieldError("Higgsfield's answer could not be read. Update its CLI: npm install -g @higgsfield/cli@latest");
  }
}

export type HfAccount =
  | { state: "missing" | "signed-out" }
  | { state: "workspace"; workspaces: { id: string; name: string }[] }
  | { state: "error"; message: string }
  | { state: "ready"; credits: number | null; plan: string };

/** Whether Higgsfield can be used, and the credits left. The account's email address stays here. */
export async function account(): Promise<HfAccount> {
  if (!program()) return { state: "missing" };
  try {
    const a = obj(await hf(["account", "status"]));
    return { state: "ready", credits: typeof a.credits === "number" ? a.credits : null, plan: str(a.subscription_plan_type) };
  } catch (err) {
    if (!/no workspace selected/i.test((err as Error).message)) return failed(err);
  }
  // It says the same when nobody is signed in; only asking for the workspaces tells the two apart.
  try {
    return { state: "workspace", workspaces: list(await hf(["workspace", "list"])).map((w) => ({ id: str(w.id), name: str(w.name) || "Private" })).filter((w) => JOB_ID.test(w.id)) };
  } catch (err) {
    return failed(err);
  }
}

function failed(err: unknown): HfAccount {
  if (!(err instanceof UserError)) throw err;
  return /auth login|not authenticated|session expired/i.test(`${err.message} ${String(err.cause ?? "")}`) ? { state: "signed-out" } : { state: "error", message: err.message };
}

export type HfModelName = Pick<HfModel, "job_type" | "display_name" | "type">;

export async function models(): Promise<HfModelName[]> {
  return list(await hf(["model", "list"]))
    .map((m) => ({ job_type: str(m.job_type), display_name: str(m.display_name), type: str(m.type) }))
    .filter((m) => m.type === "video" || m.type === "image");
}

export async function model(id: unknown): Promise<HfModel> {
  if (typeof id !== "string" || !/^[a-z0-9][a-z0-9_.-]{0,80}$/i.test(id)) throw new UserError("Unknown Higgsfield model.");
  const m = obj(await hf(["model", "get", id]));
  const params = list(m.params).map((p) => ({ name: str(p.name), type: str(p.type), default: p.default, required: p.required === true, ...(Array.isArray(p.enum) ? { enum: p.enum.map(String) } : {}) }));
  return { job_type: str(m.job_type) || id, display_name: str(m.display_name) || id, type: str(m.type), params };
}

/** The CLI's arguments for what was filled in. Only settings of the model's form pass, each as one `--name=value`. */
export function generateArgs(m: HfModel, values: HfValues): string[] {
  const missing = missingFields(m);
  if (missing.length) throw new UserError(`${m.display_name} needs ${missing.join(", ")}, which cannot be given here. Use it on higgsfield.ai; the result shows up in the list below.`);
  const args = [m.job_type];
  for (const f of fieldsOf(m)) {
    const value = String(values[f.name] ?? "").trim();
    if (!value) {
      if (f.required && !f.initial) throw new UserError(`${f.label} is required.`);
      continue;
    }
    // The CLI reads "@file" as "the contents of this file", which would send a local file to Higgsfield.
    if (value.startsWith("@")) throw new UserError(`${f.label} cannot start with @.`);
    if (value.length > 10_000) throw new UserError(`${f.label} is too long.`);
    if (f.kind === "choice" && !f.options.includes(value)) throw new UserError(`${f.label} must be one of: ${f.options.join(", ")}.`);
    if (f.kind === "number" && !Number.isFinite(Number(value))) throw new UserError(`${f.label} must be a number.`);
    if (f.kind === "switch" && value !== "true" && value !== "false") throw new UserError(`${f.label} must be true or false.`);
    if (value !== f.initial) args.push(`--${f.name}=${value}`);
  }
  const start = String(values[START_IMAGE] ?? "").trim();
  if (start) {
    // An id only: the CLI would upload a path.
    if (!takesStartImage(m) || !JOB_ID.test(start)) throw new UserError("The first frame has to be an image made with Higgsfield, for a model that takes one.");
    args.push(`--start-image=${start}`);
  }
  return args;
}

export interface HfRequest {
  model: unknown;
  values: HfValues;
}

/** Credits this would cost. Does not generate anything. */
export async function price(req: HfRequest): Promise<number> {
  return priceOf(generateArgs(await model(req.model), req.values));
}

async function priceOf(args: string[]): Promise<number> {
  const { credits } = obj(await hf(["generate", "cost", ...args]));
  if (typeof credits !== "number" || !Number.isFinite(credits)) throw new UserError("Higgsfield did not say what this costs, so nothing was started.");
  return credits;
}

/** Job ids in the answer to `generate create`. */
function jobIds(v: unknown): string[] {
  if (typeof v === "string") return JOB_ID.test(v) ? [v] : [];
  if (Array.isArray(v)) return v.flatMap(jobIds);
  const o = obj(v);
  const own = jobIds(o.id ?? o.job_id);
  return own.length ? own : [o.jobs, o.job_ids, o.ids, o.data].flatMap((x) => (x === undefined ? [] : jobIds(x)));
}

/** Start a generation. `credits` is the price the person agreed to; when it has changed, nothing starts. */
/** `campaign`: the project it is made for, if one was chosen; the price is written down there at once. */
export async function generate(store: Store, req: HfRequest & { credits: unknown; campaign?: string }): Promise<{ jobs: string[] }> {
  const project = req.campaign ? parseCampaign(req.campaign).campaign : null;
  const chosen = await model(req.model);
  const args = generateArgs(chosen, req.values);
  const now = await priceOf(args);
  if (req.credits !== now) throw new UserError(`This now costs ${now} credits. Check the price again before you start.`);
  try {
    const jobs = jobIds(await hf(["generate", "create", ...args], 180_000));
    if (project) for (const job of jobs) note(store, { job: job.toLowerCase(), project, model: chosen.display_name, credits: now / jobs.length });
    return { jobs };
  } catch (err) {
    // No clear answer can still mean a started, paid job: never invite a blind second try.
    if (err instanceof HiggsfieldError && /in time|could not be read|no response/i.test(err.message)) {
      throw new UserError(`${err.message} It may have started all the same: look at the list below before you try again.`);
    }
    throw err;
  }
}

/** The generation is paid for by now, so a full disk or the like must not look like a failed one. */
function note(store: Store, clip: Parameters<typeof addClip>[1]) {
  try {
    addClip(store, clip);
  } catch (err) {
    console.error("The credits of this generation were not written down:", err);
  }
}

export interface HfJob {
  id: string;
  model: string;
  job_type: string;
  status: string;
  running: boolean;
  created_at: string;
  prompt: string;
  /** What can be saved here; null for sound, 3D and the like, and while it is being made. */
  kind: "video" | "image" | null;
  url: string | null;
  preview: string | null;
  /** The version it was saved as. */
  href: string | null;
  /** What it cost; null when the account's latest transactions do not have it. */
  credits: number | null;
}

const https = (v: unknown): string | null => (typeof v === "string" && URL.canParse(v) && new URL(v).protocol === "https:" ? v : null);
const extOf = (url: string) => path.posix.extname(new URL(url).pathname).slice(1).toLowerCase();
const kindOf = (url: string): HfJob["kind"] => (extOf(url) === "mp4" ? "video" : /^(png|jpe?g|webp)$/.test(extOf(url)) ? "image" : null);

function savedAs(store: Store, id: string): string | null {
  const r = store.readRegistry().runs.find((r) => r.params.higgsfield_job === id);
  return r ? `/r/${r.project}/${r.version}` : null;
}

interface Spent {
  at: number;
  name: string;
  credits: number;
}

/** The latest 100 payments of the account. Extra information: without it everything else still works. */
async function payments(): Promise<Spent[]> {
  try {
    return list(obj(await hf(["account", "transactions", "--size", "100"])).items)
      .filter((t) => t.action === "spend" && typeof t.credits === "number")
      .map((t) => ({ at: Date.parse(str(t.created_at)), name: str(t.display_name), credits: Math.abs(t.credits as number) }));
  } catch (err) {
    if (err instanceof UserError) return [];
    throw err;
  }
}

/** A payment does not name its generation, but is made for the same model right after it. */
const PAID_WITHIN_MS = 3000;
export function creditsOf(jobs: { id: string; model: string; created_at: string }[], paid: Spent[]): Map<string, number> {
  const found = new Map<string, number>();
  const left = [...paid].sort((a, b) => a.at - b.at);
  for (const j of [...jobs].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))) {
    const made = Date.parse(j.created_at);
    const i = left.findIndex((p) => p.name === j.model && p.at >= made && p.at - made <= PAID_WITHIN_MS);
    if (i >= 0) found.set(j.id, left.splice(i, 1)[0].credits);
  }
  return found;
}

/** Credits spent on the account lately, wherever that was. */
export async function spending(): Promise<{ credits: number; count: number; since: string | null }> {
  const paid = await payments();
  return { credits: Math.round(paid.reduce((n, p) => n + p.credits, 0) * 100) / 100, count: paid.length, since: paid.length ? new Date(Math.min(...paid.map((p) => p.at))).toISOString() : null };
}

function toJob(store: Store, j: Json): HfJob {
  const status = str(j.status);
  const url = status === "completed" ? https(j.result_url) : null;
  const kind = url ? kindOf(url) : null;
  const preview = https(j.min_result_url) ?? https(j.thumbnail_url) ?? (kind === "image" ? url : null);
  return { id: str(j.id), model: str(j.display_name) || str(j.job_type), job_type: str(j.job_type), status, running: isRunning(status), created_at: str(j.created_at), prompt: str(obj(j.params).prompt), kind, url, preview, href: savedAs(store, str(j.id)), credits: null };
}

/** The account's latest generations, wherever they were made: here, on higgsfield.ai or by an agent through its connector. */
export async function recent(store: Store): Promise<HfJob[]> {
  const [found, paid] = await Promise.all([hf(["generate", "list"]), payments()]);
  const jobs = list(found).filter((j) => JOB_ID.test(str(j.id))).map((j) => toJob(store, j));
  const credits = creditsOf(jobs, paid);
  fillCredits(store, credits);
  return jobs.map((j) => ({ ...j, credits: credits.get(j.id) ?? null }));
}

/** Versions saved before their payment was known get it now. */
function fillCredits(store: Store, credits: Map<string, number>) {
  const lacks = (r: { params: Json }) => r.params.credits === undefined && credits.has(str(r.params.higgsfield_job));
  if (!store.readRegistry().runs.some(lacks)) return;
  store.updateRegistry((reg) => {
    for (const r of reg.runs) if (lacks(r)) r.params.credits = credits.get(str(r.params.higgsfield_job));
  });
}

const saving = new Set<string>();
/** Versions are logged one after the other: two at once would both take the campaign's next free number. */
let logging: Promise<unknown> = Promise.resolve();

/** Download a finished generation and log it as the campaign's next version. Costs nothing. */
export async function save(store: Store, o: { job: unknown; campaign: string; version?: string }): Promise<Result> {
  if (typeof o.job !== "string" || !JOB_ID.test(o.job)) throw new UserError("Unknown Higgsfield generation.");
  const id = o.job.toLowerCase();
  const { campaign } = parseCampaign(o.campaign);
  const known = savedAs(store, id);
  if (known) throw new UserError(`Already saved as ${known.slice(3)}.`);
  if (saving.has(id)) throw new UserError("This one is being saved already.");
  saving.add(id);
  let dir: string | null = null;
  try {
    const [got, paid] = await Promise.all([hf(["generate", "get", id]), payments()]);
    const raw = obj(got);
    const job = toJob(store, raw);
    if (!job.url) throw new UserError(job.running ? "Higgsfield is still making this one." : `There is no result to save (${job.status || "unknown status"}).`);
    if (!job.kind) throw new UserError(`Only videos (.mp4) and images (.png, .jpg, .webp) can be saved as a version, not .${extOf(job.url)}.`);
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "motionmind-higgsfield-"));
    const slug = job.job_type.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "higgsfield";
    const file = path.join(dir, `${slug}-${id.slice(0, 8)}.${extOf(job.url)}`);
    await download(job.url, file);
    const seed = obj(raw.params).seed;
    const params = {
      // A seed that lost digits as a JSON number is worse than none.
      ...generationParams({ model: job.model, prompt: job.prompt, seed: Number.isSafeInteger(seed) || (typeof seed === "string" && /^-?\d+$/.test(seed)) ? seed : undefined, credits: creditsOf([job], paid).get(job.id) }),
      higgsfield_model: job.job_type,
      higgsfield_job: id,
    };
    const words = job.prompt.replace(/\s+/g, " ").trim();
    const common = {
      campaign,
      title: words ? `${words.slice(0, 70)}${words.length > 70 ? "…" : ""}` : job.model,
      params,
      source: { kind: "file" as const, file: null },
    };
    const log = () => {
      const target = { ...common, version: o.version ?? versionName(nextVersionNumber(store, campaign), slug) };
      return job.kind === "video" ? logVideo(store, { ...target, video: file }) : logImages(store, { ...target, source: file, origin: target.source });
    };
    const logged = logging.then(log);
    logging = logged.catch(() => {});
    const result = await logged;
    note(store, { job: id, project: campaign, model: job.model, credits: params.credits ?? null });
    return result;
  } finally {
    saving.delete(id);
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
}

async function download(url: string, file: string) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(10 * 60_000) });
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
    await pipeline(Readable.fromWeb(res.body as ReadableStream), fs.createWriteStream(file));
  } catch (err) {
    throw new UserError(`The result could not be downloaded from Higgsfield (${(err as Error).message}). Nothing was saved; try again.`);
  }
}
