// Bring in finished work from anywhere on the computer: look what a folder holds (`motionmind inspect`), then copy it into the store
// as archived versions (`motionmind archive`). Always a copy: the originals are never changed, and where each came from is recorded.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { UPLOADS } from "./attachments.ts";
import * as hf from "./hyperframes.ts";
import { canClone, sha256 } from "./media.ts";
import { isImageDeliverable, logImages, logVideo, type Result } from "./runs.ts";
import { expandHome, isDir, isFile, parseCampaign, stamp, UserError, type RegistryRun, type RunSource, type Store } from "./store.ts";

const VIDEO = /\.(mp4|mov|m4v|webm)$/i;
/** Folders that are really one file of an app, and those that never hold finished work. */
const CLOSED = /\.(app|photoslibrary|fcpbundle|imovielibrary|tvlibrary|musiclibrary|framework)$/i;
const SKIP: Record<string, true> = { node_modules: true, __MACOSX: true };
const MAX_ENTRIES = 100_000;
/** Left free on the disk, for contact sheets and everything else on the computer. */
const RESERVE = 200 * 1024 ** 2;

export interface Found {
  path: string;
  kind: "video" | "image";
  size: number;
  /** When the file was last changed: usually when it was exported. */
  modified: string;
  /** The same content: a version (`<brand>/<campaign> <version>`) or another file that was found. */
  same_as: string | null;
}
export interface Inspection {
  files: Found[];
  /** HyperFrames projects. Of these only the videos in renders/ are listed as files. */
  projects: { path: string; renders: number }[];
  /** Folders that could not be opened. */
  unreadable: string[];
  /** Bytes the new files would take, and what the disk has left. */
  needed: number;
  free: number;
}

const inside = (dir: string, p: string) => p === dir || p.startsWith(dir.endsWith(path.sep) ? dir : dir + path.sep);
const absolute = (store: Store, p: string) => path.resolve(store.root, expandHome(p));

function outside(store: Store, abs: string) {
  if (inside(path.resolve(store.root), abs) && !inside(store.path(UPLOADS), abs)) throw new UserError(`${abs} is in this workspace already.`);
}

function walk(start: string, skip: string, out: Pick<Inspection, "projects" | "unreadable">, visit: (file: string) => void) {
  let seen = 0;
  const open = (dir: string) => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return void out.unreadable.push(dir);
    }
    if ((seen += entries.length) > MAX_ENTRIES) throw new UserError(`${start} holds too many files to look through. Choose a smaller folder.`);
    if (hf.isProject(dir)) {
      const renders = path.join(dir, "renders");
      const videos = isDir(renders) ? fs.readdirSync(renders).filter((n) => !n.startsWith(".") && VIDEO.test(n)) : [];
      out.projects.push({ path: dir, renders: videos.length });
      return videos.forEach((n) => visit(path.join(renders, n)));
    }
    for (const e of entries) {
      const abs = path.join(dir, e.name);
      if (e.name.startsWith(".") || Object.hasOwn(SKIP, e.name) || abs === skip) continue;
      if (e.isDirectory()) {
        if (!CLOSED.test(e.name)) open(abs);
      } else if (e.isFile()) visit(abs);
    }
  };
  open(start);
}

const kindOf = (file: string): Found["kind"] | null => (VIDEO.test(file) ? "video" : isImageDeliverable(path.basename(file)) ? "image" : null);

/** Versions by the size of their video: only a file of the same size can be the same, so only those are read through. */
function versionsBySize(store: Store) {
  const bySize = new Map<number, { hash: string; ref: string }[]>();
  for (const r of store.readRegistry().runs) {
    const hash = r.hashes?.mp4_sha256;
    const size = r.artifacts.mp4 ? fs.statSync(store.path(r.artifacts.mp4), { throwIfNoEntry: false })?.size : undefined;
    if (hash && size) bySize.set(size, [...(bySize.get(size) ?? []), { hash, ref: `${r.project} ${r.version}` }]);
  }
  return bySize;
}

/** Whether a copy shares its data with the original on this disk, so it takes no room. */
const cost = (store: Store, file: string, size: number) => (canClone(file, store.root) ? 0 : size);
const freeSpace = (store: Store) => {
  const s = fs.statfsSync(store.root);
  return s.bavail * s.bsize;
};

/** What is in these files and folders. Changes nothing. */
export async function inspect(store: Store, targets: string[]): Promise<Inspection> {
  store.ensure();
  const found = new Map<string, Found>();
  const out: Inspection = { files: [], projects: [], unreadable: [], needed: 0, free: freeSpace(store) };
  const visit = (file: string) => {
    const kind = kindOf(file);
    const stat = kind && fs.statSync(file, { throwIfNoEntry: false });
    if (kind && stat && stat.size) found.set(file, { path: file, kind, size: stat.size, modified: stat.mtime.toISOString(), same_as: null });
  };
  for (const t of targets) {
    const abs = absolute(store, t);
    outside(store, abs);
    if (isDir(abs)) walk(abs, path.resolve(store.root), out, visit);
    else if (isFile(abs)) visit(abs);
    else throw new UserError(`Not found: ${abs}`);
  }
  // Oldest first: of two equal files the first one is the original.
  out.files = [...found.values()].sort((a, b) => a.modified.localeCompare(b.modified) || a.path.localeCompare(b.path));
  const versions = versionsBySize(store);
  const sizes = new Map<number, Found[]>();
  for (const f of out.files) sizes.set(f.size, [...(sizes.get(f.size) ?? []), f]);
  for (const [size, files] of sizes) {
    const known = versions.get(size) ?? [];
    if (files.length + known.length < 2) continue;
    const seen = new Map(known.map((k) => [k.hash, k.ref]));
    for (const f of files) {
      const hash = (await sha256(f.path)) ?? "";
      f.same_as = seen.get(hash) ?? null;
      if (!f.same_as) seen.set(hash, f.path);
    }
  }
  out.needed = out.files.reduce((n, f) => n + (f.same_as ? 0 : cost(store, f.path, f.size)), 0);
  return out;
}

const mb = (bytes: number) => (bytes >= 1024 ** 3 ? `${(bytes / 1024 ** 3).toFixed(1)} GB` : `${(bytes / 1024 ** 2).toFixed(bytes < 1024 ** 2 * 10 ? 1 : 0)} MB`);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const MAX_LINES = 200;

export function describeInspection(i: Inspection): string[] {
  const of = (kind: Found["kind"]) => i.files.filter((f) => f.kind === kind);
  const same = i.files.filter((f) => f.same_as).length;
  const lines = [
    `${plural(of("video").length, "video")}, ${plural(of("image").length, "image")}, ${mb(i.files.reduce((n, f) => n + f.size, 0))}${same ? ` · ${same} already here or found twice` : ""}`,
    `Copying takes ${mb(i.needed)} more; ${mb(i.free)} is free.${i.needed + RESERVE > i.free ? " NOT ENOUGH ROOM." : ""}`,
  ];
  const folders = new Map<string, Found[]>();
  for (const f of i.files) folders.set(path.dirname(f.path), [...(folders.get(path.dirname(f.path)) ?? []), f]);
  let left = MAX_LINES;
  for (const [dir, files] of folders) {
    if (left <= 0) break;
    lines.push("", `${dir}/`);
    for (const f of files.slice(0, left)) lines.push(`  ${stamp(new Date(f.modified)).slice(0, 10)}  ${mb(f.size).padStart(8)}  ${path.basename(f.path)}${f.same_as ? `  = ${f.same_as}` : ""}`);
    left -= files.length;
  }
  if (left < 0) lines.push("", `… ${-left} more or longer folders: inspect one folder at a time, or use --json.`);
  if (i.projects.length) lines.push("", "HyperFrames projects (the newest render is saved together with its project):", ...i.projects.map((p) => `  ${p.path} · ${plural(p.renders, "render")}${p.renders ? "" : " · copy it with `motionmind import`"}`));
  if (i.unreadable.length) lines.push("", `Could not be opened: ${i.unreadable.slice(0, 5).join(", ")}${i.unreadable.length > 5 ? ` and ${i.unreadable.length - 5} more` : ""}`);
  return lines;
}

/** `Promo Kopi (final) 2.mp4` → `promo-kopi-final-2`; without the random part an attachment got. */
const stemOf = (store: Store, file: string) => {
  const stem = path.basename(file, path.extname(file));
  return inside(store.path(UPLOADS), file) ? stem.replace(/-[0-9a-f]{6}$/, "") : stem;
};
const slugOf = (name: string) => name.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48).replace(/-+$/, "") || "import";

/** An attachment has no place of its own on the computer: the browser does not say where it came from. */
const originOf = (store: Store, file: string): RunSource => ({ kind: "file", file: inside(store.path(UPLOADS), file) ? null : file, file_mtime: fs.statSync(file).mtime.toISOString() });

/** The project a render came from, for the newest render only: older ones were made from what the project was then. */
function projectOf(file: string): string | null {
  const renders = path.dirname(file);
  const dir = path.dirname(renders);
  if (path.basename(renders) !== "renders" || !hf.isProject(dir)) return null;
  const time = (n: string) => fs.statSync(path.join(renders, n)).mtimeMs;
  const newest = fs.readdirSync(renders).filter((n) => !n.startsWith(".") && VIDEO.test(n)).sort((a, b) => time(b) - time(a))[0];
  return newest === path.basename(file) ? dir : null;
}

export interface ArchiveOptions {
  campaign: string;
  /** Videos, images, and folders (every video in them). */
  files: string[];
  /** All the images are one deliverable, such as a carousel, instead of one version each. */
  together?: boolean;
  title?: string;
  /** Start nothing new after this long; running it again goes on where it stopped, because what is here is skipped. */
  maxMs?: number;
  onLine?: (line: string) => void;
}

/** Copy finished work into a campaign, oldest first, each file as an archived version. */
export async function archive(store: Store, opts: ArchiveOptions): Promise<Result> {
  const { campaign } = parseCampaign(opts.campaign);
  store.assertWritable(store.campaignDir(campaign));
  if (!opts.files.length) throw new UserError("Name the files to copy in.");
  const wrong = opts.files.map((f) => absolute(store, f)).find((f) => isFile(f) && !kindOf(f));
  if (wrong) throw new UserError(`Not a video or an image MotionMind can keep: ${wrong}`);
  const named = new Set(opts.files.map((f) => absolute(store, f)));
  const { files } = await inspect(store, opts.files);
  const videos = files.filter((f) => f.kind === "video");
  // Images found in a folder are often loose material: only those that were named, or meant as one set, are kept.
  const images = files.filter((f) => f.kind === "image" && (opts.together || named.has(f.path)));
  const passed = files.length - videos.length - images.length;
  const sets = opts.together ? (images.length ? [images] : []) : images.map((i) => [i]);
  if (opts.title && videos.length + sets.length > 1) throw new UserError("--title is for one version. Leave it out: each version gets the name of its file.");

  const lines: string[] = [];
  const say = (line: string) => (lines.push(line), opts.onLine?.(line));
  const started = Date.now();
  let saved = 0;
  let failed = 0;
  let last: Result | null = null;
  const jobs = [...videos.map((v) => [v]), ...sets].sort((a, b) => a[0].modified.localeCompare(b[0].modified));
  if (!jobs.length) throw new UserError(`No videos to copy in.${passed ? ` ${plural(passed, "image")} found: name them, or add --together to keep them as one set.` : ""}`);
  for (const [n, job] of jobs.entries()) {
    const first = job[0];
    const label = job.length > 1 ? `${job.length} images from ${path.dirname(first.path)}` : first.path;
    const same = first.kind === "video" ? first.same_as : await sameImages(store, job);
    if (same) {
      say(`= ${label} · skipped, the same as ${same}`);
      continue;
    }
    if (opts.maxMs && Date.now() - started > opts.maxMs) {
      say(`${jobs.length - n} left. Run the same command again to go on.`);
      break;
    }
    const src = first.kind === "video" ? projectOf(first.path) : null;
    const need = job.reduce((sum, f) => sum + cost(store, f.path, f.size), 0) + (src ? hf.projectSize(src) : 0);
    if (need + RESERVE > freeSpace(store)) {
      say(`Stopped: not enough room on the disk for ${label} (${mb(need)}, ${mb(freeSpace(store))} free). ${jobs.length - n} left.`);
      failed++;
      break;
    }
    const stem = job.length > 1 ? path.basename(path.dirname(first.path)) : stemOf(store, first.path);
    const name = job.length > 1 && inside(store.path(UPLOADS), first.path) ? "images" : stem;
    const common = { campaign, stage: "archived" as const, name: slugOf(opts.title ?? name), title: opts.title ?? name };
    try {
      last =
        first.kind === "video"
          ? await logVideo(store, { ...common, video: first.path, src, source: originOf(store, first.path) })
          : await logImages(store, { ...common, source: first.path, files: job.map((f) => f.path).sort((a, b) => a.localeCompare(b, "en", { numeric: true })), origin: job.length > 1 ? { ...originOf(store, first.path), file: null, dir: inside(store.path(UPLOADS), first.path) ? null : path.dirname(first.path) } : originOf(store, first.path) });
      saved++;
      say(`+ ${last.href} · ${label}`);
    } catch (err) {
      // One broken file must not stop the rest.
      failed++;
      say(`! ${label} was not saved: ${(err as Error).message.split("\n")[0]}`);
    }
  }
  if (passed) say(`${plural(passed, "image")} in these folders left out: name them, or add --together to keep them as one set.`);
  if (!saved && failed) throw new UserError(lines.join("\n"));
  return { lines: [...lines, `Copied ${plural(saved, "version")} into ${campaign}. The originals are unchanged.`], href: saved === 1 ? last!.href : `/c/${campaign}` };
}

/** The version that has exactly these images. */
async function sameImages(store: Store, images: Found[]): Promise<string | null> {
  const hashes = (await Promise.all(images.map((f) => sha256(f.path)))).sort().join("\n");
  for (const r of store.readRegistry().runs) {
    const files = r.artifacts.images ?? [];
    if (files.length !== images.length) continue;
    if (images.length === 1 && r.hashes?.images_sha256 !== createHash("sha256").update(hashes).digest("hex")) continue;
    const theirs = (await Promise.all(files.map((f) => sha256(store.path(f))))).sort().join("\n");
    if (theirs === hashes) return `${r.project} ${r.version}`;
  }
  return null;
}

/** For work that was finished before it came in: the date of the original file, so it stands between what was made then. */
export function originallyMade(reg: RegistryRun | null): number | null {
  const at = reg?.source?.kind === "file" && reg.source.file_mtime ? Date.parse(reg.source.file_mtime) : NaN;
  return Number.isNaN(at) ? null : at;
}
