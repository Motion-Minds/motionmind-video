// Measurements of a rendered video (ffprobe + EBU R128 loudness) and its contact sheet.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { isFile, UserError } from "./store.ts";

export const run = promisify(execFile);
const BIG = { maxBuffer: 64 * 1024 * 1024 };

/** Whether `cmd` is an executable on PATH (with PATHEXT on Windows, where npm-installed CLIs are .cmd shims). */
export function onPath(cmd: string): boolean {
  const exts = process.platform === "win32" ? ["", ...(process.env.PATHEXT ?? ".COM;.EXE;.BAT;.CMD").split(";")] : [""];
  return (process.env.PATH ?? "").split(path.delimiter).some((dir) => dir && exts.some((ext) => isFile(path.join(dir, cmd + ext))));
}

export interface MediaMetrics {
  width: number;
  height: number;
  fps: number;
  frames: number;
  duration_s: number;
  size_mb: number;
  bitrate_kbps: number;
  video_codec: string | null;
  audio_codec: string | null;
  has_audio: boolean;
  integrated_lufs: number | null;
  lra_lu: number | null;
  true_peak_dbfs: number | null;
}

interface ProbeStream {
  codec_type?: string;
  codec_name?: string;
  width?: number;
  height?: number;
  r_frame_rate?: string;
  nb_frames?: string;
}

const round = (n: number, digits: number) => Math.round(n * 10 ** digits) / 10 ** digits;
const last = (re: RegExp, text: string) => {
  const all = [...text.matchAll(re)];
  return all.length ? Number(all[all.length - 1][1]) : null;
};

export async function probe(video: string): Promise<MediaMetrics> {
  let json: { streams?: ProbeStream[]; format?: { duration?: string; size?: string; bit_rate?: string } };
  try {
    const { stdout } = await run("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,codec_name,width,height,r_frame_rate,nb_frames",
      "-show_entries", "format=duration,size,bit_rate", "-of", "json", video], BIG);
    json = JSON.parse(stdout);
  } catch (err) {
    throw new UserError(`ffprobe could not read '${video}': ${(err as Error).message}`);
  }
  const v = json.streams?.find((s) => s.codec_type === "video") ?? {};
  const a = json.streams?.find((s) => s.codec_type === "audio");
  const fmt = json.format ?? {};
  const [num, den] = (v.r_frame_rate ?? "0/1").split("/").map(Number);
  const fps = round(num / Math.max(1, den || 1), 2);
  const duration = Number(fmt.duration ?? 0);

  let lufs = null, lra = null, tp = null;
  if (a) {
    // ebur128 prints its summary on stderr; a failed measurement leaves the loudness fields null.
    const res = await run("ffmpeg", ["-hide_banner", "-nostats", "-i", video, "-af", "ebur128=peak=true", "-f", "null", "-"], BIG).catch((e) => e);
    const log = String(res.stderr ?? "");
    lufs = last(/Integrated loudness:\s+I:\s*([-\d.]+)\s*LUFS/g, log);
    lra = last(/Loudness range:\s+LRA:\s*([-\d.]+)\s*LU/g, log);
    tp = last(/True peak:\s+Peak:\s*([-\d.]+)\s*dBFS/g, log);
  }
  return {
    width: Number(v.width ?? 0),
    height: Number(v.height ?? 0),
    fps,
    frames: Number(v.nb_frames) || Math.round(duration * fps),
    duration_s: round(duration, 2),
    size_mb: round(Number(fmt.size ?? 0) / (1024 * 1024), 2),
    bitrate_kbps: Math.round(Number(fmt.bit_rate ?? 0) / 1000),
    video_codec: v.codec_name ?? null,
    audio_codec: a?.codec_name ?? null,
    has_audio: Boolean(a),
    integrated_lufs: lufs,
    lra_lu: lra,
    true_peak_dbfs: tp,
  };
}

/** Whether a copy of `file` into `dir` can share its data with the original (APFS: same disk). */
export function canClone(file: string, dir: string): boolean {
  if (process.platform !== "darwin") return false;
  const APFS = 26;
  return fs.statSync(file).dev === fs.statSync(dir).dev && fs.statfsSync(dir).type === APFS;
}

/**
 * Copy a file without using room for a second copy where the disk can share it. Node's COPYFILE_FICLONE does that on Linux (btrfs, XFS)
 * but makes a full copy on macOS, where cp -c shares it, and copies as usual on other disks.
 */
export async function copyShared(from: string, to: string) {
  if (process.platform === "darwin") {
    try {
      await run("/bin/cp", ["-c", from, to]);
      return fs.chmodSync(to, 0o644);
    } catch {
      fs.rmSync(to, { force: true });
    }
  }
  fs.copyFileSync(from, to, fs.constants.COPYFILE_FICLONE);
}

export async function sha256(file: string): Promise<string | null> {
  if (!isFile(file)) return null;
  const hash = createHash("sha256");
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk as Buffer);
  return hash.digest("hex");
}

/** Pixel size of a still image (PNG, JPEG, WebP) via ffprobe. */
export async function probeImage(file: string): Promise<{ width: number; height: number }> {
  try {
    const { stdout } = await run("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "json", file], BIG);
    const s = (JSON.parse(stdout).streams ?? [])[0] ?? {};
    if (!s.width || !s.height) throw new Error("no image stream");
    return { width: Number(s.width), height: Number(s.height) };
  } catch (err) {
    throw new UserError(`ffprobe could not read the image '${file}': ${(err as Error).message}`);
  }
}

// Time labels on the contact sheet need a font and ffmpeg's drawtext filter (absent from builds without libfreetype,
// e.g. Homebrew's ffmpeg 8+). Without either, the sheet is made without labels.
const LABEL_FONTS = [
  "/System/Library/Fonts/Supplemental/Arial.ttf",
  "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", // Debian, Ubuntu
  "/usr/share/fonts/dejavu-sans-fonts/DejaVuSans.ttf", // Fedora, RHEL
  "/usr/share/fonts/TTF/DejaVuSans.ttf", // Arch
  "/usr/share/fonts/truetype/DejaVuSans.ttf", // openSUSE
  "/usr/share/fonts/dejavu/DejaVuSans.ttf", // Alpine
  "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
  "C:/Windows/Fonts/arial.ttf",
];

let drawtext: Promise<boolean> | undefined;
const hasDrawtext = () =>
  (drawtext ??= run("ffmpeg", ["-hide_banner", "-filters"], BIG).then((r) => /^\s*\S+\s+drawtext\s/m.test(r.stdout), () => false));

/** One frame every `every` seconds, 10 per row, each stamped with its time when ffmpeg can draw text. */
export async function contactSheet(video: string, out: string, durationS: number, every = 1): Promise<void> {
  const rows = Math.max(1, Math.ceil((durationS || 1) / every / 10));
  const font = LABEL_FONTS.find(isFile);
  const label = font && (await hasDrawtext())
    ? `,drawtext=fontfile='${font.replace(/:/g, "\\:")}':text='%{pts\\:hms}':x=8:y=h-34:fontsize=22:fontcolor=white:box=1:boxcolor=black@0.55:boxborderw=6`
    : "";
  await run("ffmpeg", ["-v", "error", "-y", "-i", video, "-vf", `fps=1/${every},scale=270:-2${label},tile=10x${rows}:padding=6:color=white`, "-frames:v", "1", out], BIG);
}

export const aspectOf = (m: { width?: number; height?: number }) =>
  !m.width || !m.height ? undefined : m.height > m.width ? "9:16" : m.width > m.height ? "16:9" : "1:1";
