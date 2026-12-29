// Run operations shared by the `motionmind` CLI and the Studio: create, snapshot, log, render, edit, promote, track.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { readSidecar } from "./generation.ts";
import * as hf from "./hyperframes.ts";
import { aspectOf, contactSheet, copyShared, probe, probeImage, sha256 } from "./media.ts";
import { qaIssues } from "./qa.ts";
import {
  defaultRunId, expandHome, isDir, isFile, listDirs, nextVersionNumber, packageDir, parseCampaign, stamp, Store, VERSION, UserError,
  type Engine, type RegistryRun, type RunSource, type Stage, type TrackedProject,
} from "./store.ts";

export interface Result {
  lines: string[];
  href?: string;
  runId?: string;
}

/** Campaign memory template: the store's own templates/ first, else the package default. */
function campaignTemplate(store: Store, name: string, campaign: string): string {
  const file = [store.path("templates", name), path.join(packageDir(), "templates", name)].find(isFile);
  if (!file) throw new UserError(`Template ${name} not found.`);
  return fs.readFileSync(file, "utf8").replaceAll("{{project}}", campaign);
}

function ensureCampaignMemory(store: Store, campaign: string, version: string): string[] {
  const dir = store.campaignDir(campaign);
  const files: [string, () => string][] = [
    ["TASTE.md", () => campaignTemplate(store, "TASTE.md", campaign)],
    ["PROGRESS.md", () =>
      `# PROGRESS – ${campaign}   (updated ${stamp()})\nPhase: brief\nCurrent version: ${version} → runs/${version}/video.mp4\n` +
      "Done: -\nIn progress: -\nNext step: complete the brief in TASTE.md §1\nOpen issues / user feedback not yet fixed: -\nApprovals: -\n" +
      `Key files: TASTE.md, plan/design.html, runs/${version}/src/\n`],
    ["LOG.md", () => `# LOG – ${campaign}\n\n`],
    ["plan/design.html", () => campaignTemplate(store, "design.html", campaign)],
  ];
  const created: string[] = [];
  for (const [rel, content] of files) {
    const file = path.join(/*turbopackIgnore: true*/ dir, rel);
    if (isFile(file)) continue;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content());
    created.push(store.rel(file));
  }
  return created;
}

const runExists = (store: Store, dir: string) =>
  new UserError(`Run '${store.rel(dir)}' already exists. Finished versions are never overwritten; create a new v<N+1>.`);

function newRunDir(store: Store, campaign: string, version: string): string {
  if (!VERSION.test(version)) throw new UserError(`Version must look like v<N>-<slug>, e.g. v1-first-cut: '${version}'`);
  const dir = store.runDir(campaign, version);
  store.assertWritable(dir);
  if (fs.existsSync(dir)) throw runExists(store, dir);
  return dir;
}

/** newRunDir plus the creation itself: a non-recursive mkdir is atomic, so two writers can never both own the same run. */
function claimRunDir(store: Store, campaign: string, version: string): string {
  const dir = newRunDir(store, campaign, version);
  store.ensure();
  fs.mkdirSync(path.dirname(dir), { recursive: true });
  try {
    fs.mkdirSync(dir);
  } catch (err) {
    throw (err as NodeJS.ErrnoException).code === "EEXIST" ? runExists(store, dir) : err;
  }
  return dir;
}

/** Claim the next auto-numbered run folder: the number is read and the folder created under the registry lock. */
export function claimNextRunDir(store: Store, campaign: string, suffix: string): { version: string; runDir: string } {
  return store.withRegistryLock(() => {
    const version = `v${nextVersionNumber(store, campaign)}-${suffix}`;
    return { version, runDir: claimRunDir(store, campaign, version) };
  });
}

function breakdownStub(store: Store, runDir: string, campaign: string, version: string, engine: string): string {
  const file = path.join(runDir, "breakdown.md");
  fs.writeFileSync(file, `# Breakdown — ${campaign} (${version})\n\n- **Skill / Engine:** \`${engine}\`\n\n| Time | Scene | Motion & easing | SFX |\n|---|---|---|---|\n`);
  return store.rel(file);
}

/** Snapshot shared/brands/<brand>/{logos,fonts} into src/assets/brand/: a run never reads shared/ at render time. */
function seedBrandAssets(store: Store, brand: string, src: string): string[] {
  return (["logos", "fonts"] as const).flatMap((kind) => {
    const origin = store.path("shared", "brands", brand, kind);
    if (!isDir(origin) || !fs.readdirSync(origin).some((n) => !n.startsWith("."))) return [];
    const dst = path.join(src, "assets", "brand", kind);
    fs.cpSync(origin, dst, { recursive: true, filter: (p) => p === origin || !path.basename(p).startsWith(".") });
    return [`${store.rel(dst)}/ (copy of shared/brands/${brand}/${kind})`];
  });
}

export async function initRun(store: Store, opts: { campaign: string; version: string; resolution?: string }): Promise<Result> {
  const { brand, campaign } = parseCampaign(opts.campaign);
  const resolution = opts.resolution ?? "portrait";
  if (!(hf.HF_RESOLUTIONS as readonly string[]).includes(resolution)) throw new UserError(`Unknown resolution: ${resolution}`);
  const runDir = claimRunDir(store, campaign, opts.version);
  const src = path.join(runDir, "src");
  const created: string[] = [];
  try {
    await hf.init(runDir, resolution);
    created.push(`${store.rel(src)}/ (HyperFrames ${hf.HF_VERSION} project, ${resolution})`, ...seedBrandAssets(store, brand, src));
    created.push(breakdownStub(store, runDir, campaign, opts.version, `hyperframes ${hf.HF_VERSION}`));
    // Last: PROGRESS.md names this version, so it is only written once the run exists for good.
    created.unshift(...ensureCampaignMemory(store, campaign, opts.version));
  } catch (err) {
    fs.rmSync(runDir, { recursive: true, force: true });
    throw err;
  }
  store.appendLog(campaign, `init ${opts.version} · engine: hyperframes ${hf.HF_VERSION} (${resolution}) · runs/${opts.version}/ · ok`);
  return {
    lines: [`New run: ${store.rel(runDir)}`, ...created.map((c) => `  + ${c}`)],
    href: `/r/${campaign}/${opts.version}`,
  };
}

/** Copy an existing HyperFrames project (e.g. from the desktop app) into a new run's src/. */
export async function importRun(store: Store, opts: { source: string; campaign: string; version: string }): Promise<Result> {
  const origin = path.resolve(expandHome(opts.source));
  if (!hf.isProject(origin)) throw new UserError(`'${origin}' is not a HyperFrames project (needs an index.html with data-composition-id).`);
  const { campaign } = parseCampaign(opts.campaign);
  const runDir = newRunDir(store, campaign, opts.version);
  if (origin === runDir || runDir.startsWith(origin + path.sep) || origin.startsWith(runDir + path.sep)) {
    throw new UserError("The import source must not be inside or above the target run.");
  }
  claimRunDir(store, campaign, opts.version);
  const src = path.join(runDir, "src");
  const created: string[] = [];
  let files = 0;
  try {
    hf.copyProject(origin, src);
    hf.pin(src);
    files = fs.readdirSync(src, { recursive: true }).filter((f) => isFile(path.join(src, String(f)))).length;
    created.push(`${store.rel(src)}/ (${files} files from ${origin}, hyperframes@${hf.versionOf(src)})`);
    created.push(breakdownStub(store, runDir, campaign, opts.version, `hyperframes ${hf.versionOf(src)} (import)`));
    created.unshift(...ensureCampaignMemory(store, campaign, opts.version));
  } catch (err) {
    fs.rmSync(runDir, { recursive: true, force: true });
    throw err;
  }
  store.appendLog(campaign, `import ${opts.version} · from ${origin} · hyperframes ${hf.versionOf(src)} · runs/${opts.version}/src/ · ${files} files`);
  return { lines: [`Imported run: ${store.rel(runDir)}`, ...created.map((c) => `  + ${c}`)], href: `/r/${campaign}/${opts.version}` };
}

/** Target of edit/render: a run's src/ (version given) or the tracked project's own folder (no version). */
function editTarget(store: Store, campaign: string, version?: string): { dir: string; lock: string; label: string } {
  if (version) {
    if (!VERSION.test(version)) throw new UserError(`Version must look like v<N>-<slug>, e.g. v1-first-cut: '${version}'`);
    const runDir = store.runDir(campaign, version);
    const src = path.join(runDir, "src");
    if (!hf.isProject(src)) throw new UserError(`'${store.rel(runDir)}' is not a HyperFrames run (src/ holds no HyperFrames project).`);
    return { dir: src, lock: path.join(runDir, hf.EDIT_LOCK), label: version };
  }
  const tracked = findTracked(store, campaign);
  if (!tracked) throw new UserError(`Campaign '${campaign}' tracks no project; give a version or run \`motionmind track\` first.`);
  if (tracked.engine !== "hyperframes") throw new UserError(`Project '${tracked.dir}' is not a HyperFrames project.`);
  return { dir: tracked.dir, lock: path.join(store.campaignDir(campaign), hf.EDIT_LOCK), label: tracked.dir };
}

export async function editRun(store: Store, opts: { campaign: string; version?: string; stop?: boolean }): Promise<Result> {
  const { campaign } = parseCampaign(opts.campaign);
  const t = editTarget(store, campaign, opts.version);
  if (opts.stop) {
    await hf.closeEditor(t.dir, t.lock);
    store.appendLog(campaign, `edit done ${t.label} · HyperFrames Studio closed · lock released`);
    return { lines: [`Editor closed; the agent may change ${t.label} again. Before editing files, run \`npx hyperframes history\` in ${t.dir}.`] };
  }
  const existing = hf.readLock(t.lock);
  if (existing) return { lines: [`Already open: ${existing.url} (PID ${existing.pid}, since ${existing.started_at})`], href: existing.url };
  const lock = await hf.openEditor(t.dir, t.lock);
  store.appendLog(campaign, `edit start ${t.label} · HyperFrames Studio ${lock.url} · agent must not change files until \`motionmind edit --stop\``);
  return { lines: [`HyperFrames Studio: ${lock.url}`], href: lock.url };
}

/** With a version, a production or archived run is frozen: its video.mp4 is only replaced with `force` (logged). */
export async function renderRun(store: Store, opts: { campaign: string; version?: string; crf?: number; force?: boolean; signal?: AbortSignal }): Promise<Result> {
  const { campaign } = parseCampaign(opts.campaign);
  const t = editTarget(store, campaign, opts.version);
  const warn = hf.readLock(t.lock) ? ["Warning: the project is open in HyperFrames Studio; the render uses the files saved so far."] : [];

  if (!opts.version) {
    // Tracked project: render into its own renders/ folder (as HyperFrames does), then log the file as a new run.
    const stampName = new Date().toISOString().replace(/[-:]/g, "").replace("T", "_").slice(0, 15);
    const out = path.join(t.dir, "renders", `${path.basename(t.dir)}_${stampName}.mp4`);
    try {
      await hf.render(t.dir, out, opts.crf, opts.signal);
    } catch (err) {
      if (err instanceof hf.RenderCancelled) throw new hf.RenderCancelled("Render cancelled. The partial file was removed and nothing was logged.");
      throw err;
    }
    const logged = await logVideo(store, { campaign, video: out, src: t.dir, slug: "render", source: { kind: "tracked", dir: t.dir, file: out, file_mtime: fs.statSync(out).mtime.toISOString() } });
    return { ...logged, lines: [...warn, ...logged.lines] };
  }

  const runDir = store.runDir(campaign, opts.version);
  const video = path.join(runDir, "video.mp4");
  const tmp = path.join(runDir, "cache", "render.mp4");
  const runRel = store.rel(runDir);
  const logged = store.readRegistry().runs.find((r) => r.run_dir === runRel);
  const frozen = logged && (logged.stage === "production" || logged.stage === "archived") ? logged : undefined;
  if (frozen && !opts.force) {
    throw new UserError(`'${frozen.run_id}' (${opts.version}) is ${frozen.stage}: its video is frozen. Create v<N+1> (motionmind init), or re-render in place with: motionmind render ${campaign} ${opts.version} --force`);
  }
  const replaced = frozen ? (await sha256(video))?.slice(0, 12) ?? "none" : "";
  try {
    await hf.render(t.dir, tmp, opts.crf, opts.signal);
  } catch (err) {
    if (err instanceof hf.RenderCancelled) throw new hf.RenderCancelled(`Render cancelled. ${fs.existsSync(video) ? "video.mp4 is unchanged" : "No video.mp4 was written"} and nothing was logged.`);
    throw err;
  }
  fs.renameSync(tmp, video);
  const m = await probe(video);
  await contactSheet(video, path.join(runDir, "contact-sheet.png"), m.duration_s);
  store.appendLog(campaign, `render ${opts.version} · hyperframes ${hf.versionOf(t.dir)} crf ${opts.crf ?? 18} · video.mp4 + contact-sheet.png · ${m.width}x${m.height} ${m.duration_s} s, ${m.integrated_lufs} LUFS / TP ${m.true_peak_dbfs}`);
  if (frozen) store.appendLog(campaign, `render ${opts.version} · --force on a ${frozen.stage} run · replaced video sha256 ${replaced}`);
  const issues = qaIssues(m);
  const lines = [...warn, `${store.rel(video)} · ${m.width}x${m.height} · ${m.duration_s} s · ${m.size_mb} MB · ${m.integrated_lufs ?? "—"} LUFS · TP ${m.true_peak_dbfs ?? "—"} dBFS`];
  if (frozen) lines.push(`Forced: the ${frozen.stage} video of '${frozen.run_id}' was replaced (previous sha256 ${replaced}).`);
  // An already-logged run keeps its stage/title and gets the measurements of the new file, except that a production
  // run whose new render fails QA drops back to staging (production only ever holds QA-passing or forced renders).
  const hash = await sha256(video);
  let demoted = false;
  const updated = store.updateRegistry((reg) => {
    const entry = reg.runs.find((r) => r.run_dir === runRel);
    if (!entry) return null;
    entry.metrics = { ...m };
    entry.hashes = { ...entry.hashes, mp4_sha256: hash };
    entry.artifacts = { ...entry.artifacts, mp4: store.rel(video), contact_sheet: store.rel(path.join(runDir, "contact-sheet.png")) };
    entry.params = { ...entry.params, ...hf.params(t.dir) };
    if (entry.stage === "production" && issues.length) {
      entry.stage = "staging";
      demoted = true;
    }
    return entry;
  });
  if (updated && demoted) {
    store.appendLog(campaign, `demote ${opts.version} · ${updated.run_id} → staging · new render fails QA: ${issues.join("; ")}`);
    lines.push(`QA: ${issues.join(" · ")} — '${updated.run_id}' moved from production back to staging; fix and re-render, or promote with --force.`);
  } else lines.push(...qaWarning(issues));
  lines.push(updated ? `Registry '${updated.run_id}' updated (stage ${updated.stage}).` : `${runRel}/contact-sheet.png · then \`motionmind log\`.`);
  return { lines, runId: updated?.run_id };
}

export interface LogOptions {
  campaign: string;
  video: string;
  version?: string;
  /** Suffix for an auto-numbered version, e.g. "render" → v4-render-1029-1430. */
  slug?: string;
  /** The whole suffix of an auto-numbered version, e.g. "opening" → v4-opening. */
  name?: string;
  /** Project folder to snapshot into the run's src/ (HyperFrames parameters are read from it). */
  src?: string | null;
  title?: string;
  stage?: Stage;
  runId?: string;
  params?: Record<string, unknown>;
  metrics?: Record<string, number>;
  notes?: string;
  sheet?: string;
  breakdown?: string;
  design?: string;
  source?: RunSource;
  /** Log as production even when the measured video fails QA. */
  force?: boolean;
}

const toRel = (store: Store, p: string | undefined | null) => {
  if (!p) return null;
  const abs = path.resolve(store.root, expandHome(p));
  return isFile(abs) ? store.rel(abs) : null;
};

function slugTime(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
}

/** The short default id (<brand>-<campaign>-v<N>) unless another run's folder already uses it; then the full version, then -2, -3. */
function uniqueRunId(runs: RegistryRun[], campaign: string, version: string, runRel: string): string {
  const taken = new Set(runs.filter((r) => r.run_dir !== runRel).map((r) => r.run_id));
  const full = `${campaign.replace("/", "-")}-${version}`;
  const free = [defaultRunId(campaign, version), full].find((id) => !taken.has(id));
  if (free) return free;
  for (let n = 2; ; n++) if (!taken.has(`${full}-${n}`)) return `${full}-${n}`;
}

/** Log a rendered video as a run: snapshot it (and its project) into the store, measure it, write the registry. */
export async function logVideo(store: Store, opts: LogOptions): Promise<Result> {
  const claim: { dir: string | null } = { dir: null };
  try {
    return await recordVideo(store, opts, claim);
  } catch (err) {
    // Only a folder this call created and did not register yet: a failed log leaves no half-made run behind.
    if (claim.dir) fs.rmSync(claim.dir, { recursive: true, force: true });
    throw err;
  }
}

async function recordVideo(store: Store, opts: LogOptions, claim: { dir: string | null }): Promise<Result> {
  const { campaign } = parseCampaign(opts.campaign);
  const videoIn = path.resolve(store.root, expandHome(opts.video));
  if (!isFile(videoIn)) throw new UserError(`Video not found: ${videoIn}`);
  const stage = opts.stage ?? "staging";
  const campaignRuns = store.campaignDir(campaign) + path.sep + "runs" + path.sep;
  // Checked before anything is probed or copied: a bad --src or --version must not cost a full measurement or leave a
  // run folder behind. The version is claimed for real (atomically) further down.
  if (!videoIn.startsWith(campaignRuns)) {
    if (opts.src && !isDir(path.resolve(expandHome(opts.src)))) throw new UserError(`Project folder not found: ${path.resolve(expandHome(opts.src))}`);
    if (opts.version) newRunDir(store, campaign, opts.version);
  }
  // Measured before anything is copied, so a production log that fails QA leaves nothing behind.
  const metrics = await probe(videoIn);
  const issues = qaIssues(metrics);
  const overridden = stage === "production" && issues.length > 0;
  if (overridden && !opts.force) throw qaError(path.basename(videoIn), issues);
  store.ensure();

  let runDir: string;
  let video: string;
  let version: string;
  if (videoIn.startsWith(campaignRuns)) {
    // Already inside one of this campaign's runs (authored in the store): log in place.
    version = videoIn.slice(campaignRuns.length).split(path.sep)[0];
    if (opts.version && opts.version !== version) throw new UserError(`The video is in run ${version}, not ${opts.version}.`);
    runDir = store.runDir(campaign, version);
    video = videoIn;
  } else {
    const mtime = fs.statSync(videoIn).mtime;
    if (opts.version) {
      version = opts.version;
      runDir = claimRunDir(store, campaign, version);
    } else {
      ({ version, runDir } = claimNextRunDir(store, campaign, opts.name ?? `${opts.slug ?? "log"}-${slugTime(mtime)}`));
    }
    claim.dir = runDir;
    video = path.join(runDir, "video.mp4");
    await copyShared(videoIn, video);
    if (opts.src) {
      const src = path.resolve(expandHome(opts.src));
      hf.copyProject(src, path.join(runDir, "src"));
      if (hf.isProject(src)) hf.pin(path.join(runDir, "src"));
    }
  }

  let sheet = toRel(store, opts.sheet) ?? toRel(store, path.join(runDir, "contact-sheet.png"));
  if (!sheet) {
    await contactSheet(video, path.join(runDir, "contact-sheet.png"), metrics.duration_s);
    sheet = store.rel(path.join(runDir, "contact-sheet.png"));
  }
  const srcDir = path.join(runDir, "src");
  const engineParams = hf.isProject(srcDir) ? hf.params(srcDir) : { engine: "mp4" };
  const generation = readSidecar(videoIn);
  const aspect = aspectOf(metrics);
  const runRel = store.rel(runDir);
  const hash = await sha256(video);

  const entry: Omit<RegistryRun, "run_id"> = {
    project: campaign,
    version,
    run_dir: runRel,
    stage,
    created_at: stamp(),
    title: opts.title || `${campaign} — ${version}`,
    params: {
      skill_engine: engineParams.engine === "hyperframes" ? `hyperframes ${engineParams.hyperframes_version}` : "mp4",
      aspect,
      ...(aspect === "9:16" ? { safe_area: "4:5 (1080×1350, y 285–1635)" } : {}),
      ...engineParams,
      ...generation.params,
      ...opts.params,
    },
    artifacts: {
      mp4: store.rel(video),
      contact_sheet: sheet,
      breakdown: toRel(store, opts.breakdown) ?? toRel(store, path.join(runDir, "breakdown.md")),
      design_board: toRel(store, opts.design) ?? toRel(store, path.join(store.campaignDir(campaign), "plan", "design.html")),
      src: isDir(srcDir) ? store.rel(srcDir) : null,
    },
    // Measured values win: a --metric must not overwrite the loudness the QA gate reads.
    metrics: { ...opts.metrics, ...metrics },
    hashes: { mp4_sha256: hash },
    source: opts.source ?? { kind: videoIn.startsWith(campaignRuns) ? "hub" : "file", file: videoIn.startsWith(campaignRuns) ? null : videoIn },
    notes: opts.notes ?? "",
  };

  // The id is chosen under the registry lock, so it is checked against the runs that exist right now.
  const runId = store.updateRegistry((reg) => {
    const id = opts.runId ?? reg.runs.find((r) => r.run_dir === runRel)?.run_id ?? uniqueRunId(reg.runs, campaign, version, runRel);
    const clash = reg.runs.find((r) => r.run_id === id && r.run_dir !== runRel);
    if (clash) throw new UserError(`run_id '${id}' is already used by ${clash.project} ${clash.version}; pass another --run-id.`);
    const run: RegistryRun = { run_id: id, ...entry };
    if (stage === "production") demoteOthers(reg.runs, run);
    reg.runs = [...reg.runs.filter((r) => r.run_id !== id && r.run_dir !== runRel), run];
    return id;
  });
  claim.dir = null;
  store.appendLog(campaign, `log ${version} · ${runId} (${stage}) · ${metrics.width}x${metrics.height} ${metrics.duration_s} s · ${metrics.integrated_lufs != null ? `${metrics.integrated_lufs} LUFS` : "no audio"}${overridden ? ` · QA overridden: ${issues.join("; ")}` : ""}`);
  return {
    lines: [
      `Run '${runId}' (${stage}) · ${runRel} · ${metrics.width}x${metrics.height} · ${metrics.duration_s} s · ${metrics.integrated_lufs ?? "—"} LUFS · TP ${metrics.true_peak_dbfs ?? "—"}`,
      ...(overridden ? [`QA overridden: ${issues.join(" · ")}`] : qaWarning(issues)),
      ...generation.warnings,
    ],
    href: `/r/${campaign}/${version}`,
    runId,
  };
}

// ---------------------------------------------------------------------------------------------
// Image deliverables (carousels, covers, thumbnails): logged like videos, minus the loudness QA
// ---------------------------------------------------------------------------------------------

const IMAGE_FILE = /\.(png|jpe?g|webp)$/i;
const SHEET_FILE = /contact[-_ ]?sheet/i;
/** A file that counts as part of an image deliverable (contact sheets are previews, not deliverables). */
export const isImageDeliverable = (name: string) => IMAGE_FILE.test(name) && !SHEET_FILE.test(name);

const ASPECTS: [string, number][] = [["9:16", 9 / 16], ["2:3", 2 / 3], ["4:5", 4 / 5], ["3:4", 3 / 4], ["1:1", 1], ["4:3", 4 / 3], ["3:2", 3 / 2], ["1.91:1", 1.91], ["16:9", 16 / 9]];
/** Named ratio within 2 % (1080×1350 → 4:5), else the ratio to 1 with two decimals (2400×1000 → 2.4:1, 600×1000 → 1:1.67). */
export function imageAspect(width: number, height: number): string {
  const r = width / height;
  const named = ASPECTS.find(([, v]) => Math.abs(r / v - 1) < 0.02);
  if (named) return named[0];
  const two = (n: number) => String(Math.round(n * 100) / 100);
  return r >= 1 ? `${two(r)}:1` : `1:${two(1 / r)}`;
}

const imagesIn = (dir: string) => fs.readdirSync(dir).filter((n) => !n.startsWith(".") && isImageDeliverable(n) && isFile(path.join(dir, n))).sort();

export interface LogImagesOptions {
  campaign: string;
  /** A run folder of this campaign (logged in place), another folder (its top-level images are copied), or one image. */
  source: string;
  /** The images themselves, in order, when they are not simply everything in one folder; `source` is then the first. */
  files?: string[];
  version?: string;
  /** The suffix of an auto-numbered version. */
  name?: string;
  title?: string;
  stage?: Stage;
  runId?: string;
  params?: Record<string, unknown>;
  notes?: string;
  /** Where the images come from, when `source` is only a temporary copy. */
  origin?: RunSource;
}

/** Log an image deliverable as a run: same registry, stages and promote rules as video; no loudness QA. */
export async function logImages(store: Store, opts: LogImagesOptions): Promise<Result> {
  const claim: { dir: string | null } = { dir: null };
  try {
    return await recordImages(store, opts, claim);
  } catch (err) {
    if (claim.dir) fs.rmSync(claim.dir, { recursive: true, force: true });
    throw err;
  }
}

async function recordImages(store: Store, opts: LogImagesOptions, claim: { dir: string | null }): Promise<Result> {
  const { campaign } = parseCampaign(opts.campaign);
  const src = path.resolve(store.root, expandHome(opts.source));
  const stage = opts.stage ?? "staging";
  const campaignRuns = store.campaignDir(campaign) + path.sep + "runs" + path.sep;
  const inPlace = isDir(src) && src.startsWith(campaignRuns) && !src.slice(campaignRuns.length).includes(path.sep);
  let files: string[];
  if (opts.files) files = opts.files;
  else if (isDir(src)) {
    if (fs.readdirSync(src).some((n) => /\.mp4$/i.test(n))) throw new UserError(`${src} contains a video; log the .mp4 file instead.`);
    files = imagesIn(src).map((n) => path.join(src, n));
  } else if (isFile(src) && isImageDeliverable(path.basename(src))) files = [src];
  else throw new UserError(`Not an image or a folder: ${src}`);
  if (!files.length) throw new UserError(`No .png/.jpg/.webp images in ${src} (contact sheets do not count).`);
  // Measured before anything is copied: an unreadable image leaves no run folder behind.
  const sizes = await Promise.all(files.map(probeImage));
  store.ensure();

  let runDir: string;
  let version: string;
  if (inPlace) {
    version = path.basename(src);
    if (opts.version && opts.version !== version) throw new UserError(`The images are in run ${version}, not ${opts.version}.`);
    runDir = src;
  } else {
    if (src.startsWith(store.path("projects") + path.sep)) throw new UserError(`'${src}' belongs to another campaign or is not a run folder; log it from its own campaign.`);
    const mtime = fs.statSync(src).mtime;
    ({ version, runDir } = opts.version ? { version: opts.version, runDir: claimRunDir(store, campaign, opts.version) } : claimNextRunDir(store, campaign, opts.name ?? `images-${slugTime(mtime)}`));
    claim.dir = runDir;
    const copies: string[] = [];
    for (const f of files) {
      // Images from different folders can have the same name.
      let dest = path.join(runDir, path.basename(f));
      for (let n = 2; fs.existsSync(dest); n++) dest = path.join(runDir, `${path.basename(f, path.extname(f))}-${n}${path.extname(f)}`);
      await copyShared(f, dest);
      copies.push(dest);
    }
    files = copies;
  }

  // The deliverable's format is the most common ratio, so a wide preview strip next to 4:5 slides does not set it.
  const aspects = sizes.map((s) => imageAspect(s.width, s.height));
  const count = (a: string) => aspects.filter((x) => x === a).length;
  const aspect = aspects.reduce((best, a) => (count(a) > count(best) ? a : best), aspects[0]);
  const first = sizes[aspects.indexOf(aspect)];
  const mixed = aspects.some((a) => a !== aspect);
  const runRel = store.rel(runDir);
  const perFile = await Promise.all(files.map(sha256));
  // One image can carry a <file>.gen.json like a video; a set has no single prompt, so a folder takes flags only.
  const generation = isFile(src) && files.length === 1 ? readSidecar(src) : { params: {}, warnings: [] };
  const entry: Omit<RegistryRun, "run_id"> = {
    project: campaign,
    version,
    run_dir: runRel,
    stage,
    created_at: stamp(),
    title: opts.title || `${campaign} — ${version}`,
    params: { skill_engine: "image", engine: "image", aspect, ...(mixed ? { mixed_sizes: true } : {}), ...generation.params, ...opts.params },
    artifacts: {
      images: files.map((f) => store.rel(f)),
      breakdown: toRel(store, path.join(runDir, "breakdown.md")),
      design_board: toRel(store, path.join(store.campaignDir(campaign), "plan", "design.html")),
    },
    metrics: {
      width: first.width,
      height: first.height,
      images: files.length,
      size_mb: Math.round(files.reduce((n, f) => n + fs.statSync(f).size, 0) / 10485.76) / 100,
    },
    hashes: { images_sha256: createHash("sha256").update(perFile.join("\n")).digest("hex") },
    source: opts.origin ?? (inPlace ? { kind: "hub" } : { kind: "file", dir: isDir(src) ? src : null, file: isDir(src) ? null : src }),
    notes: opts.notes ?? "",
  };

  const runId = store.updateRegistry((reg) => {
    const id = opts.runId ?? reg.runs.find((r) => r.run_dir === runRel)?.run_id ?? uniqueRunId(reg.runs, campaign, version, runRel);
    const clash = reg.runs.find((r) => r.run_id === id && r.run_dir !== runRel);
    if (clash) throw new UserError(`run_id '${id}' is already used by ${clash.project} ${clash.version}; pass another --run-id.`);
    const run: RegistryRun = { run_id: id, ...entry };
    if (stage === "production") demoteOthers(reg.runs, run);
    reg.runs = [...reg.runs.filter((r) => r.run_id !== id && r.run_dir !== runRel), run];
    return id;
  });
  claim.dir = null;
  const spec = `${files.length} image${files.length === 1 ? "" : "s"} · ${first.width}x${first.height} (${aspect}${mixed ? ", mixed sizes" : ""})`;
  store.appendLog(campaign, `log ${version} · ${runId} (${stage}) · ${spec}`);
  return { lines: [`Run '${runId}' (${stage}) · ${runRel} · ${spec}`, ...generation.warnings], href: `/r/${campaign}/${version}`, runId };
}

const kindOf = (r: RegistryRun) => (r.params.engine === "image" ? "image" : "video");

/** One production version per output kind (video / images) and aspect ratio per campaign: the previous one moves to archived. */
function demoteOthers(runs: RegistryRun[], target: RegistryRun) {
  for (const r of runs) {
    if (r.project === target.project && kindOf(r) === kindOf(target) && r.params.aspect === target.params.aspect && r.run_id !== target.run_id && r.stage === "production") {
      r.stage = "archived";
    }
  }
}

function qaError(what: string, issues: string[]) {
  return new UserError(`QA failed for '${what}': ${issues.join("; ")}. Fix the mix and re-render, or override (CLI: --force; Studio: the override checkbox).`);
}

function qaWarning(issues: string[]): string[] {
  return issues.length ? [`QA: ${issues.join(" · ")} — promotion to production is blocked until fixed (or forced).`] : [];
}

/**
 * The run a CLI reference names: a run_id first, else a version. A version that several campaigns use is ambiguous;
 * `campaign` (<brand>/<campaign>) narrows the search.
 */
export function findRun(runs: RegistryRun[], ref: string, campaign?: string): RegistryRun {
  const pool = campaign ? runs.filter((r) => r.project === campaign) : runs;
  const where = campaign ? ` in ${campaign}` : "";
  const byId = pool.find((r) => r.run_id === ref);
  if (byId) return byId;
  const byVersion = pool.filter((r) => r.version === ref);
  if (byVersion.length === 1) return byVersion[0];
  if (!byVersion.length) throw new UserError(`Run '${ref}' not found${where}.`);
  throw new UserError(
    `'${ref}' matches ${byVersion.length} runs${where}; use the run_id${campaign ? "" : " or add --campaign <brand>/<campaign>"}:\n` +
      byVersion.map((r) => `  ${r.run_id.padEnd(34)} ${r.project}`).join("\n"),
  );
}

/** Production requires the measured QA rules (core/qa.ts) to pass unless `force`. */
export function promote(store: Store, runId: string, stage: Stage, force = false, campaign?: string): Result {
  let issues: string[] = [];
  const target = store.updateRegistry((reg) => {
    const t = findRun(reg.runs, runId, campaign);
    if (stage === "production") {
      issues = qaIssues(t.metrics);
      if (issues.length && !force) throw qaError(t.run_id, issues);
      demoteOthers(reg.runs, t);
    }
    t.stage = stage;
    return t;
  });
  const note = issues.length ? ` · QA overridden: ${issues.join("; ")}` : "";
  store.appendLog(target.project, `promote ${target.version} · ${target.run_id} → ${stage}${note}`);
  return { lines: [`'${target.run_id}' → ${stage}`, ...(issues.length ? [`QA overridden: ${issues.join(" · ")}`] : [])], runId: target.run_id };
}

// ---------------------------------------------------------------------------------------------
// Tracking external projects (HyperFrames desktop/Studio projects, export folders of any editor)
// ---------------------------------------------------------------------------------------------

export const findTracked = (store: Store, campaign: string) => store.readConfig().tracked.find((t) => t.campaign === campaign) ?? null;

export function track(store: Store, opts: { dir: string; campaign: string; backfill?: boolean }): Result {
  const { campaign } = parseCampaign(opts.campaign);
  const dir = path.resolve(expandHome(opts.dir));
  if (!isDir(dir)) throw new UserError(`Folder not found: ${dir}`);
  if (dir === store.root || dir.startsWith(store.root + path.sep)) throw new UserError("A tracked project must live outside the tracking store.");
  const engine: Engine = hf.isProject(dir) ? "hyperframes" : "mp4";
  store.ensure();
  const config = store.readConfig();
  const other = config.tracked.find((t) => t.dir === dir && t.campaign !== campaign);
  if (other) throw new UserError(`'${dir}' is already tracked by ${other.campaign}.`);
  const now = new Date().toISOString();
  const entry: TrackedProject = { campaign, dir, engine, since: opts.backfill ? new Date(0).toISOString() : now, added_at: now };
  config.tracked = [...config.tracked.filter((t) => t.campaign !== campaign), entry];
  store.writeConfig(config);
  store.appendLog(campaign, `track ${dir} · engine ${engine}${opts.backfill ? " · including earlier renders" : ""}`);
  return {
    lines: [
      `Tracking ${dir} → ${campaign} (${engine}).`,
      `Every new ${engine === "hyperframes" ? `render in ${path.join(dir, "renders")}` : `.mp4 in ${dir}`} becomes a new run (stage staging) while \`motionmind ui\` or \`motionmind watch\` runs.`,
    ],
    href: `/c/${campaign}`,
  };
}

export function untrack(store: Store, campaign: string): Result {
  const config = store.readConfig();
  if (!config.tracked.some((t) => t.campaign === campaign)) throw new UserError(`Campaign '${campaign}' tracks no project.`);
  config.tracked = config.tracked.filter((t) => t.campaign !== campaign);
  store.writeConfig(config);
  store.appendLog(campaign, "untrack · logged runs are kept");
  return { lines: [`Stopped tracking ${campaign}; logged runs are kept.`] };
}

const VIDEO_EXT = /\.mp4$/i;
/** A file still being written is skipped until it has been quiet this long. */
const SETTLE_MS = 3000;

function renderFiles(t: TrackedProject): string[] {
  const dir = t.engine === "hyperframes" ? path.join(t.dir, "renders") : t.dir;
  return isDir(dir) ? fs.readdirSync(dir).filter((n) => VIDEO_EXT.test(n) && !n.startsWith(".")).map((n) => path.join(dir, n)) : [];
}

/** HyperFrames Studio writes <render>.meta.json ({"status":"complete","durationMs":…}) next to each render. */
function renderMeta(file: string): { status?: string; durationMs?: number } | null {
  const meta = file.replace(/\.mp4$/i, ".meta.json");
  if (!isFile(meta)) return null;
  try {
    return JSON.parse(fs.readFileSync(meta, "utf8"));
  } catch {
    return { status: "writing" };
  }
}

/**
 * Autolog: log every new render of every tracked project. A render with a meta file is taken once its status is
 * "complete"; one without (CLI, other editors) once it has been quiet for SETTLE_MS. `skip` remembers files already
 * judged in this process (path@mtime), so a long-running watcher does not hash the same duplicate twice.
 */
export async function scanTracked(store: Store, skip = new Set<string>()): Promise<Result[]> {
  const results: Result[] = [];
  for (const t of store.readConfig().tracked) {
    const since = Date.parse(t.since);
    for (const file of renderFiles(t)) {
      const st = fs.statSync(file, { throwIfNoEntry: false });
      if (!st || st.mtimeMs <= since) continue;
      const meta = renderMeta(file);
      if (meta ? meta.status !== "complete" : Date.now() - st.mtimeMs < SETTLE_MS) continue;
      const mtime = st.mtime.toISOString();
      const key = `${file}@${mtime}`;
      if (skip.has(key)) continue;
      const runs = store.readRegistry().runs;
      if (runs.some((r) => r.source?.file === file && r.source.file_mtime === mtime)) {
        skip.add(key);
        continue;
      }
      const hash = await sha256(file);
      if (runs.some((r) => r.project === t.campaign && r.hashes?.mp4_sha256 === hash) || (hash && store.readConfig().deleted_renders?.includes(hash))) {
        skip.add(key);
        continue;
      }
      skip.add(key);
      try {
        results.push(await logVideo(store, {
          campaign: t.campaign,
          video: file,
          src: t.engine === "hyperframes" ? t.dir : null,
          slug: t.engine === "hyperframes" ? "render" : "export",
          title: path.basename(file, path.extname(file)),
          metrics: typeof meta?.durationMs === "number" ? { render_ms: meta.durationMs } : undefined,
          source: { kind: "tracked", dir: t.dir, file, file_mtime: mtime },
        }));
      } catch (err) {
        results.push({ lines: [`Could not log ${file}: ${(err as Error).message}`] });
      }
    }
  }
  return results;
}

/** Move a pre-3.0 hub (dashboard/registry.json, no marker) to the store layout. */
export function migrate(store: Store): Result {
  const lines: string[] = [];
  const legacy = store.path("dashboard", "registry.json");
  if (isFile(legacy) && !isFile(store.path("registry.json"))) {
    fs.renameSync(legacy, store.path("registry.json"));
    lines.push("dashboard/registry.json → registry.json");
  }
  const staticUi = store.path("dashboard", "index.html");
  if (isFile(staticUi)) {
    fs.rmSync(staticUi);
    lines.push("dashboard/index.html removed (replaced by the Studio: `motionmind ui`)");
  }
  if (isDir(store.path("dashboard")) && !fs.readdirSync(store.path("dashboard")).length) fs.rmdirSync(store.path("dashboard"));
  const hadMarker = isFile(store.path("motionmind.store.json"));
  store.ensure();
  if (!hadMarker) lines.push("motionmind.store.json created");
  let tagged = 0;
  store.updateRegistry((reg) => {
    for (const r of reg.runs) {
      if (!r.source) {
        r.source = { kind: "hub" };
        tagged++;
      }
    }
  });
  if (tagged) lines.push(`${tagged} runs given source.kind = hub`);
  return { lines: lines.length ? [`Store ${store.root}:`, ...lines.map((l) => `  ${l}`)] : [`Store ${store.root} is already in the 3.0 format.`] };
}

export const campaignsOf = (store: Store) =>
  listDirs(store.path("projects")).flatMap((brand) => listDirs(store.path("projects", brand)).map((c) => `${brand}/${c}`));
