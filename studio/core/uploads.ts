// Files attached in the Studio's chat, kept in the store's shared/uploads/ so an agent can read them and copy them into a
// project. Kept out of git: what a video uses is copied into its src/, which is what gets versioned.
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { attachmentKind, attachmentProblem, extensionOf, MAX_FILES, UPLOADS } from "./attachments.ts";
import { contactSheet, run } from "./media.ts";
import { isFile, UserError, type Store } from "./store.ts";

const NAME = /^[a-z0-9][a-z0-9-]*-[0-9a-f]{6}\.[a-z0-9]{2,5}$/;
const STALE_MS = 24 * 60 * 60 * 1000;
/** Longer videos get no frames: reading them through would keep the user waiting. */
const FRAMES_MAX_S = 300;

export const isUploadName = (v: unknown): v is string => typeof v === "string" && NAME.test(v) && attachmentKind(v) !== null;

function fileOf(store: Store, name: unknown): string {
  if (!isUploadName(name)) throw new UserError("Unknown attachment.");
  return store.path(UPLOADS, name);
}
const partOf = (file: string) => path.join(path.dirname(file), `.${path.basename(file)}.part`);
const framesOf = (file: string) => file.replace(/\.[^.]+$/, "-frames.jpg");

/** `Logo Kopi (final).PNG` → `logo-kopi-final-3fa91c.png` */
function uploadName(original: string): string {
  const ext = extensionOf(original);
  const stem = original.slice(0, -ext.length - 1).normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const slug = stem.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48).replace(/-+$/, "");
  return `${slug || "file"}-${randomBytes(3).toString("hex")}.${ext}`;
}

function prepare(store: Store) {
  const dir = store.path(UPLOADS);
  fs.mkdirSync(dir, { recursive: true });
  const ignore = path.join(dir, ".gitignore");
  if (!fs.existsSync(ignore)) fs.writeFileSync(ignore, "*\n");
  // Uploads that were never finished.
  for (const n of fs.readdirSync(dir).filter((n) => n.startsWith(".") && n.endsWith(".part"))) {
    const abs = path.join(dir, n);
    if (Date.now() - (fs.statSync(abs, { throwIfNoEntry: false })?.mtimeMs ?? Date.now()) > STALE_MS) fs.rmSync(abs, { force: true });
  }
}

export interface UploadPart {
  /** The file's name on the user's computer. */
  name: unknown;
  /** Size of the whole file. */
  size: unknown;
  /** Where this part starts. */
  offset: unknown;
  /** The name the first part got; not sent with the first one. */
  file?: unknown;
  /** When the original was last changed, in ms. */
  modified?: unknown;
  data: Uint8Array;
}

/** Add the next part of a file. The file gets its name, and becomes visible, once it is complete. */
export async function addPart(store: Store, part: UploadPart): Promise<{ file: string; done: boolean }> {
  const original = String(part.name ?? "");
  const size = Number(part.size);
  const problem = attachmentProblem(original, size);
  if (problem) throw new UserError(problem);
  const first = part.offset === 0;
  if (first) prepare(store);
  const file = fileOf(store, first ? uploadName(original) : part.file);
  const partial = partOf(file);
  const have = first ? 0 : fs.statSync(partial, { throwIfNoEntry: false })?.size;
  if (have === undefined || have !== part.offset || !part.data.length || have + part.data.length > size) {
    fs.rmSync(partial, { force: true });
    throw new UserError(`“${original}” did not arrive completely. Attach it again.`);
  }
  fs.writeFileSync(partial, part.data, { flag: first ? "wx" : "a" });
  const done = have + part.data.length === size;
  if (done) {
    fs.renameSync(partial, file);
    const modified = Number(part.modified);
    if (modified > 0 && modified <= Date.now()) fs.utimesSync(file, new Date(), new Date(modified));
    if (attachmentKind(file) === "video") await makeFrames(file);
  }
  return { file: path.basename(file), done };
}

/** Frames of a video as one image: agents can look at pictures, not at videos. Without it the video can still be used. */
async function makeFrames(file: string) {
  try {
    const { stdout } = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]);
    const seconds = Number(stdout);
    if (seconds > 0 && seconds <= FRAMES_MAX_S) await contactSheet(file, framesOf(file), seconds, Math.max(1, Math.ceil(seconds / 40)));
  } catch {
    fs.rmSync(framesOf(file), { force: true });
  }
}

/** Remove a file that was attached and taken off again before sending. */
export function removeUpload(store: Store, name: unknown) {
  const file = fileOf(store, name);
  for (const f of [file, partOf(file), ...(attachmentKind(file) === "video" ? [framesOf(file)] : [])]) fs.rmSync(f, { force: true });
}

/** The attachments of a message, checked. */
export function checkUploads(store: Store, names: unknown): string[] {
  if (names === undefined) return [];
  if (!Array.isArray(names) || names.length > MAX_FILES) throw new UserError(`Attach at most ${MAX_FILES} files to a message.`);
  return names.map((n) => {
    if (!isFile(fileOf(store, n))) throw new UserError(`The attachment ${String(n)} is gone. Attach it again.`);
    return n as string;
  });
}

const VIEWABLE: Record<string, true> = { png: true, jpg: true, jpeg: true, webp: true, gif: true };

/** Pictures of the attachments that an agent can look at: the images, and the frames of the videos. */
export const viewable = (store: Store, names: string[]): string[] =>
  names
    .map((n) => (attachmentKind(n) === "video" ? framesOf(store.path(UPLOADS, n)) : store.path(UPLOADS, n)))
    .filter((f) => Object.hasOwn(VIEWABLE, extensionOf(f)) && isFile(f));

/** What the agent is told about them. */
export function describeUploads(store: Store, names: string[]): string {
  if (!names.length) return "";
  const lines = names.map((n) => {
    const frames = framesOf(store.path(UPLOADS, n));
    return `- ${UPLOADS}/${n}${attachmentKind(n) === "video" && isFile(frames) ? ` (its frames, in order: ${UPLOADS}/${path.basename(frames)})` : ""}`;
  });
  return `[Attached by the user, already in this workspace. Look at the pictures before you answer.\n${lines.join("\n")}\nTo use one in a version, copy it with cp into that version's src/assets/; never refer to ${UPLOADS}/ from a project.]`;
}
