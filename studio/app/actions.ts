"use server";
// Mutations call the same core functions as the `motionmind` CLI, so both always behave the same.
import path from "node:path";
import { revalidatePath } from "next/cache";
import { chatExposed } from "@/core/agent";
import { generationParams } from "@/core/generation";
import * as review from "@/core/review";
import * as runs from "@/core/runs";
import { versionName } from "@/core/naming";
import { nextVersionNumber, SLUG, VERSION, UserError } from "@/core/store";
import * as settings from "@/core/settings";
import * as tidy from "@/core/tidy";
import { finishRender, renderKey, renderStartedAt, startRender } from "@/lib/renders";
import { STAGES, getRun, readRegistry, store, type Stage } from "@/lib/hub";

/**
 * `output` is the CLI's own wording (kept as "Technical details"); `summary` and `notes` are what the Studio shows
 * first: one plain sentence, plus the lines that need attention (QA, warnings, forced overwrites).
 */
export type ActionState = { ok: boolean; output: string; href?: string; summary?: string; notes?: string[]; trashId?: string } | null;

/** CLI lines worth surfacing above the details: they change what the person should do next. */
const IMPORTANT = /^(Warning|QA|Forced)\b/;

function human(res: ActionState, summary: string): ActionState {
  if (!res?.ok) return res;
  const notes = res.output.split("\n").map((l) => l.trim()).filter((l) => IMPORTANT.test(l));
  return { ...res, summary, notes };
}

const RESOLUTIONS = ["portrait", "landscape", "square"];

async function attempt(fn: () => Promise<runs.Result> | runs.Result, revalidate = true): Promise<ActionState> {
  try {
    const r = await fn();
    if (revalidate) revalidatePath("/", "layout");
    return { ok: true, output: r.lines.join("\n"), href: r.href };
  } catch (err) {
    if (err instanceof UserError) return { ok: false, output: err.message };
    // Unexpected failure: the stack goes to the terminal, the person gets one readable line and where to look.
    console.error(err);
    const reason = (err instanceof Error ? err.message : String(err)).split("\n")[0].trim() || "unknown error";
    return { ok: false, output: `Something went wrong: ${reason}. Nothing else was changed; the full error is in the terminal running motionmind ui. Try again, or run the same step from the CLI to see more.` };
  }
}

const text = (form: FormData, key: string) => String(form.get(key) ?? "").trim();

const SLUG_HINT = "lowercase letters, digits and hyphens, e.g. demo or promo-15s";

function campaignOf(form: FormData): string | UserError {
  const [brand, campaign] = ["brand", "campaign"].map((k) => text(form, k).toLowerCase());
  if (!SLUG.test(brand)) return new UserError(brand ? `Brand '${brand}' can only use ${SLUG_HINT}.` : "Enter a brand.");
  if (!SLUG.test(campaign)) return new UserError(campaign ? `Campaign '${campaign}' can only use ${SLUG_HINT}.` : "Enter a campaign.");
  return `${brand}/${campaign}`;
}

function target(form: FormData): { campaign: string; version: string } | UserError {
  const campaign = campaignOf(form);
  if (campaign instanceof UserError) return campaign;
  const raw = text(form, "version");
  const version = raw.toLowerCase();
  return VERSION.test(version)
    ? { campaign, version }
    : new UserError(`Version '${raw}' isn't valid. Use v + a number, optionally followed by a short name: v1 or v1-first-cut (${SLUG_HINT}).`);
}

const fail = (err: UserError): ActionState => ({ ok: false, output: err.message });

/** Where a new version goes. The person only names it: the number is always the campaign's next free one. */
function newTarget(form: FormData): { campaign: string; version: string } | UserError {
  const campaign = campaignOf(form);
  return campaign instanceof UserError ? campaign : { campaign, version: versionName(nextVersionNumber(store, campaign), text(form, "name")) };
}

export async function initRun(_prev: ActionState, form: FormData): Promise<ActionState> {
  const t = newTarget(form);
  if (t instanceof UserError) return fail(t);
  const resolution = text(form, "resolution");
  if (!RESOLUTIONS.includes(resolution)) return { ok: false, output: `Unknown resolution: ${resolution}` };
  return human(await attempt(() => runs.initRun(store, { ...t, resolution })), `Created ${t.version} in ${t.campaign}. Opening it…`);
}

export async function importRun(_prev: ActionState, form: FormData): Promise<ActionState> {
  const t = newTarget(form);
  if (t instanceof UserError) return fail(t);
  const source = text(form, "source");
  if (!path.isAbsolute(source) && !source.startsWith("~/")) return { ok: false, output: "Enter the HyperFrames project folder path (absolute or ~/…, e.g. ~/Movies/my-video)." };
  return human(await attempt(() => runs.importRun(store, { source, ...t })), `Copied into ${t.campaign} as ${t.version}. The original folder was not changed. Opening it…`);
}

export async function trackProject(_prev: ActionState, form: FormData): Promise<ActionState> {
  const campaign = campaignOf(form);
  if (campaign instanceof UserError) return fail(campaign);
  const dir = text(form, "dir");
  if (!path.isAbsolute(dir) && !dir.startsWith("~/")) return { ok: false, output: "Enter the project folder path (absolute or ~/…)." };
  const backfill = form.get("backfill") === "on";
  return human(await attempt(() => runs.track(store, { dir, campaign, backfill })), `Tracking started. New renders in this folder${backfill ? " (and earlier ones)" : ""} become versions of ${campaign}.`);
}

export async function untrackProject(_prev: ActionState, form: FormData): Promise<ActionState> {
  const campaign = campaignOf(form);
  if (campaign instanceof UserError) return fail(campaign);
  return human(await attempt(() => runs.untrack(store, campaign)), "Stopped tracking. Versions already logged are kept.");
}

/** Edit / render target: a HyperFrames run (version given) or the campaign's tracked project (no version). */
function editTarget(form: FormData): { campaign: string; version?: string } | UserError {
  if (!text(form, "version")) return ((c) => (c instanceof UserError ? c : { campaign: c }))(campaignOf(form));
  const t = target(form);
  if (t instanceof UserError) return t;
  const [brand, name] = t.campaign.split("/");
  return getRun(brand, name, t.version)?.hyperframes ? t : new UserError("This version is not a HyperFrames project.");
}

export async function editRun(_prev: ActionState, form: FormData): Promise<ActionState> {
  const t = editTarget(form);
  if (t instanceof UserError) return fail(t);
  const stop = text(form, "op") === "stop";
  const res = await attempt(() => runs.editRun(store, { ...t, stop }));
  const already = res?.output.startsWith("Already open");
  return human(
    res && { ...res, href: stop ? undefined : res.href },
    stop ? "Editing finished. Agents can change this version again." : already ? "HyperFrames Studio was already open; it opens in a new tab." : "HyperFrames Studio opens in a new tab. Agents leave this version alone until you click “Done editing”.",
  );
}

export async function renderRun(_prev: ActionState, form: FormData): Promise<ActionState> {
  const t = editTarget(form);
  if (t instanceof UserError) return fail(t);
  const [brand, name] = t.campaign.split("/");
  const key = renderKey(brand, name, t.version ?? "");
  const job = key ? startRender(key) : null;
  if (!key || !job) return { ok: false, output: "This version is already rendering. Wait for it to finish, or cancel it first." };
  try {
    return human(await attempt(() => runs.renderRun(store, { ...t, signal: job.controller.signal })), t.version ? "Rendered. video.mp4 and the contact sheet are updated." : "Rendered and logged as a new version.");
  } finally {
    finishRender(key, job);
  }
}

export async function promoteRun(_prev: ActionState, form: FormData): Promise<ActionState> {
  const runId = text(form, "run_id");
  const stage = text(form, "stage") as Stage;
  if (!STAGES.includes(stage)) return { ok: false, output: `Unknown stage: ${stage}` };
  if (!readRegistry().some((r) => r.run_id === runId)) return { ok: false, output: `Version '${runId}' is not logged yet.` };
  return human(await attempt(() => runs.promote(store, runId, stage, form.get("force") === "on")), `Stage changed to ${stage}.`);
}

/** A version picked by clicking its card: it exists, so its name is taken as it is. */
const picked = (form: FormData): tidy.VersionRef => ({ campaign: `${text(form, "brand")}/${text(form, "campaign")}`, version: text(form, "version") });

export async function pinVersion(_prev: ActionState, form: FormData): Promise<ActionState> {
  return attempt(() => tidy.setPinned(store, picked(form), form.get("pinned") === "on"));
}

export async function deleteVersion(_prev: ActionState, form: FormData): Promise<ActionState> {
  const ref = picked(form);
  const [brand, name] = ref.campaign.split("/");
  if (renderStartedAt(renderKey(brand, name, ref.version))) return { ok: false, output: `${ref.version} is rendering. Wait for it to finish, or cancel it first.` };
  let trashId: string | undefined;
  const res = await attempt(() => {
    const done = tidy.deleteVersion(store, ref);
    trashId = done.trashId;
    return done;
  });
  return res && { ...res, trashId };
}

export async function restoreVersion(_prev: ActionState, form: FormData): Promise<ActionState> {
  return attempt(() => tidy.restoreVersion(store, text(form, "id")));
}

export async function purgeVersion(_prev: ActionState, form: FormData): Promise<ActionState> {
  return attempt(() => tidy.purgeVersion(store, text(form, "id")));
}

/** "AI generation" fields of the log forms. Call inside attempt(): a bad seed or cost throws a UserError. */
const generationOf = (form: FormData) =>
  generationParams({ model: text(form, "model"), prompt: text(form, "prompt"), seed: text(form, "seed"), cost_usd: text(form, "cost"), credits: text(form, "credits"), tokens: text(form, "tokens") });

export async function logRun(_prev: ActionState, form: FormData): Promise<ActionState> {
  const t = target(form);
  if (t instanceof UserError) return fail(t);
  const [brand, name] = t.campaign.split("/");
  const run = getRun(brand, name, t.version);
  if (!run?.mp4) return { ok: false, output: "This version has no .mp4 file to log yet." };
  const title = text(form, "title");
  const stage = text(form, "stage") as Stage;
  if (!title) return { ok: false, output: "Title is required." };
  if (!STAGES.includes(stage)) return { ok: false, output: `Unknown stage: ${stage}` };
  const params: Record<string, string> = {};
  for (const [key, field] of [["skill_engine", "skill"], ["concept_name", "concept"], ["hook_copy", "hook"], ["cta_copy", "cta"]] as const) {
    if (text(form, field)) params[key] = text(form, field);
  }
  return human(await attempt(() => runs.logVideo(store, {
    campaign: t.campaign,
    version: t.version,
    video: run.mp4!,
    runId: run.registry?.run_id,
    title,
    stage,
    params: { ...params, ...generationOf(form) },
    notes: text(form, "notes") || undefined,
    sheet: run.sheet ?? undefined,
    breakdown: run.breakdown ?? undefined,
    design: run.design ?? undefined,
    force: form.get("force") === "on",
  })), `Logged as ${stage}. It now shows up in the filters and in Compare.`);
}

export async function logImageRun(_prev: ActionState, form: FormData): Promise<ActionState> {
  const t = target(form);
  if (t instanceof UserError) return fail(t);
  const [brand, name] = t.campaign.split("/");
  const run = getRun(brand, name, t.version);
  if (run?.kind !== "image") return { ok: false, output: "This version has no images to log." };
  const title = text(form, "title");
  const stage = text(form, "stage") as Stage;
  if (!title) return { ok: false, output: "Title is required." };
  if (!STAGES.includes(stage)) return { ok: false, output: `Unknown stage: ${stage}` };
  const params: Record<string, string> = {};
  for (const [key, field] of [["concept_name", "concept"], ["hook_copy", "hook"], ["cta_copy", "cta"]] as const) {
    if (text(form, field)) params[key] = text(form, field);
  }
  return human(
    await attempt(() => runs.logImages(store, { campaign: t.campaign, version: t.version, source: run.dir, title, stage, params: { ...params, ...generationOf(form) }, notes: text(form, "notes") || undefined })),
    `Logged ${run.images.length} image${run.images.length === 1 ? "" : "s"} as ${stage}.`,
  );
}

// Review: the run page's comment list and verdict. Results are plain text; the page re-renders from review.json.
function reviewTarget(form: FormData): { campaign: string; version: string } | UserError {
  const t = target(form);
  if (t instanceof UserError) return t;
  const [brand, name] = t.campaign.split("/");
  return getRun(brand, name, t.version) ? t : new UserError("Version not found.");
}

const reviewer = (form: FormData) => text(form, "by") || undefined;

export async function addReviewComment(_prev: ActionState, form: FormData): Promise<ActionState> {
  const t = reviewTarget(form);
  if (t instanceof UserError) return fail(t);
  const at = text(form, "at");
  return attempt(() => {
    const c = review.addComment(store, { ...t, text: text(form, "text"), atS: at ? Number(at) : null, by: reviewer(form) });
    return { lines: [`Comment #${c.id} added${c.at_s === null ? "" : ` at ${review.timecode(c.at_s)}`}.`] };
  });
}

export async function resolveReviewComment(_prev: ActionState, form: FormData): Promise<ActionState> {
  const t = reviewTarget(form);
  if (t instanceof UserError) return fail(t);
  const id = Number(text(form, "id"));
  if (!Number.isInteger(id) || id < 1) return { ok: false, output: "Invalid comment." };
  const reopen = text(form, "op") === "reopen";
  return attempt(() => {
    review.resolveComment(store, { ...t, id, reopen });
    return { lines: [`Comment #${id} ${reopen ? "reopened" : "resolved"}.`] };
  });
}

export async function setReviewVerdict(_prev: ActionState, form: FormData): Promise<ActionState> {
  const t = reviewTarget(form);
  if (t instanceof UserError) return fail(t);
  const status = text(form, "status") as review.Verdict;
  if (!review.VERDICTS.includes(status)) return { ok: false, output: `Unknown verdict: ${status}` };
  // A verdict is a decision someone owns: unlike a comment it is never saved as the anonymous "reviewer".
  if (!reviewer(form)) return { ok: false, output: "Enter your name under “Reviewing as” before approving or requesting changes." };
  return attempt(() => {
    review.setVerdict(store, { ...t, status, note: text(form, "note"), by: reviewer(form) });
    return { lines: [status === "approved" ? "Approved. Promote it to production in the Stage panel when it should go live." : "Changes requested. The agent reads them with `motionmind review`."] };
  });
}

/** Settings of the workspace are for the person at this computer, not for whoever can reach the Studio over the network. */
function change(fn: () => runs.Result): Promise<ActionState> {
  return attempt(() => {
    if (chatExposed()) throw new UserError("Settings cannot be changed while the Studio can be reached from other computers (--host).");
    return fn();
  });
}

export async function saveSounds(_prev: ActionState, form: FormData): Promise<ActionState> {
  return change(() => settings.setSounds(store, text(form, "folder")));
}

export async function setProtected(_prev: ActionState, form: FormData): Promise<ActionState> {
  const folder = String(form.get("folder") ?? "");
  return change(() => (form.get("do") === "remove" ? settings.unprotectFolder(store, folder) : settings.protectFolder(store, folder)));
}
