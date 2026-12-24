// Where a sound hits and how loud it is there. A file's length and its volume attribute say neither: a whoosh peaks
// long after it starts, and two files with the same sample peak can be 15 dB apart to the ear.
import { run } from "./media.ts";

const RATE = 48_000;
const BLOCK = RATE / 200; // 5 ms
const HIT = 4; // blocks: 20 ms, short enough to point at a click
const LEVEL = 20; // blocks: 100 ms, long enough to compare a click with a whoosh
/** Below this a sound counts as silence. */
const FLOOR = -70;

export interface Hit {
  /** Seconds from the start of the file to its loudest moment. */
  peak_s: number;
  /** K-weighted loudness of the loudest 100 ms, in LUFS. */
  level_lufs: number;
}

/** One second-order filter over the samples, in place. */
function biquad(x: Float64Array, b0: number, b1: number, b2: number, a1: number, a2: number) {
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const x0 = x[i];
    const y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x[i] = y0;
    x2 = x1; x1 = x0; y2 = y1; y1 = y0;
  }
}

/**
 * Mean K-weighted power (ITU-R BS.1770, channels summed) of each 5 ms block; null when ffmpeg cannot read the file.
 * A mono file counts twice, because a render plays it at full level on both sides: 3 dB above a mono meter reading.
 */
async function blocks(file: string, from?: number, length?: number): Promise<Float64Array | null> {
  const range = [...(from === undefined ? [] : ["-ss", String(from)]), ...(length === undefined ? [] : ["-t", String(length)])];
  let raw: Buffer;
  try {
    const res = await run("ffmpeg", ["-v", "error", ...range, "-i", file, "-vn", "-af", "aformat=channel_layouts=mono|stereo", "-ar", String(RATE), "-c:a", "pcm_f32le", "-f", "wav", "-"], { encoding: "buffer", maxBuffer: 1024 * 1024 * 1024 });
    raw = res.stdout;
  } catch {
    return null;
  }
  const data = raw.indexOf("data", 12, "latin1") + 8;
  if (data < 44) return null;
  const channels = raw.readUInt16LE(22);
  const frames = Math.floor((raw.length - data) / (4 * channels));
  if (!frames) return null;
  const power = new Float64Array(Math.ceil(frames / BLOCK));
  for (let channel = 0; channel < channels; channel++) {
    const x = new Float64Array(frames);
    for (let i = 0; i < frames; i++) x[i] = raw.readFloatLE(data + (i * channels + channel) * 4);
    biquad(x, 1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585);
    biquad(x, 1, -2, 1, -1.99004745483398, 0.99007225036621);
    for (let i = 0; i < frames; i++) power[Math.floor(i / BLOCK)] += ((x[i] * x[i]) / BLOCK) * (2 / channels);
  }
  return power;
}

/** Mean power of `size` blocks from each block on; past the end counts as silence. */
function sliding(power: Float64Array, size: number): number[] {
  return Array.from(power, (_, i) => {
    let sum = 0;
    for (let k = i; k < Math.min(i + size, power.length); k++) sum += power[k];
    return sum / size;
  });
}

export const toLufs = (power: number) => Math.max(FLOOR, -0.691 + 10 * Math.log10(power + 1e-12));
export const toPower = (lufs: number) => 10 ** ((lufs + 0.691) / 10);
const max = (values: number[]) => values.reduce((a, b) => Math.max(a, b), 0);

/** Null when the file cannot be read or holds only silence. */
export async function measureHit(file: string, from?: number, length?: number): Promise<Hit | null> {
  const power = await blocks(file, from, length);
  if (!power) return null;
  const level = toLufs(max(sliding(power, LEVEL)));
  if (level <= FLOOR) return null;
  const hits = sliding(power, HIT);
  // The first moment within 1 dB of the loudest: in a noisy sound the very loudest 20 ms are a matter of chance.
  const first = hits.findIndex((p) => p >= max(hits) * 10 ** -0.1);
  return { peak_s: Number(((first + HIT / 2) * (BLOCK / RATE)).toFixed(3)), level_lufs: Number(level.toFixed(1)) };
}

/** Average loudness of a stretch of a file, or null when there is nothing to measure. */
export async function stretchLufs(file: string, from: number, length: number): Promise<number | null> {
  const power = await blocks(file, Math.max(0, from), length);
  return power ? toLufs(power.reduce((a, b) => a + b, 0) / power.length) : null;
}
