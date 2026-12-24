// `motionmind sfx check`: compare the approved plan (plan/sfx.md) with the <audio> clips of a version, before rendering:
// is every planned sound there, on time, and as loud as planned? Deliberately no more than that. Pictures around each
// sound, licences, density and rating by ear are in the separate motionmind-sfx tool, which reads the same plan.
import fs from "node:fs";
import path from "node:path";
import { measureHit, stretchLufs, toLufs, toPower } from "./loudness.ts";
import { isDir, isFile, parseCampaign, UserError, VERSION, type Store } from "./store.ts";

/** A hit may land this far (seconds) from its planned time: about two frames at 30 fps. */
const TOLERANCE = 0.06;
/** An effect may be this far (dB) from its planned level. */
const LEVEL_TOLERANCE = 3;

export interface PlanRow {
  time: number;
  event: string;
  /** File name without folder and extension; null for a moment that stays silent on purpose. */
  sound: string | null;
  /** dB against the music; with effects alone only the differences between rows count. Null when not given. */
  level: number | null;
}

export interface Clip {
  id: string;
  src: string;
  /** Null when the composition gives something other than a number of seconds. */
  start: number | null;
  duration: number | null;
  mediaStart: number;
  volume: number;
}

const stem = (file: string) => path.posix.basename(file.trim().replaceAll("\\", "/")).replace(/\.[a-z0-9]+$/i, "").toLowerCase();
const SILENT = /^(|-+|–|—|silen(ce|t)|none|hening)$/i;

/** Rows of the first Markdown table with a Time and a Sound column. */
export function parsePlan(text: string): PlanRow[] {
  const cells = (line: string) => line.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.replace(/[`*]/g, "").trim());
  const lines = text.split(/\r?\n/);
  const head = lines.findIndex((l) => l.trim().startsWith("|") && ["time", "sound"].every((h) => cells(l).some((c) => c.toLowerCase() === h)));
  if (head < 0) throw new UserError("The SFX plan has no table with the columns Time and Sound.");
  const names = cells(lines[head]).map((c) => c.toLowerCase());
  const col = (row: string[], name: string) => row[names.indexOf(name)] ?? "";
  const rows: PlanRow[] = [];
  for (const line of lines.slice(head + 2)) {
    if (!line.trim().startsWith("|")) break;
    const row = cells(line);
    const time = /^\d+(\.\d+)?(?=\s*s?$)/.exec(col(row, "time"))?.[0];
    if (time === undefined) throw new UserError(`SFX plan: Time must be one number of seconds, got '${col(row, "time")}'.`);
    const sound = col(row, "sound");
    const level = col(row, "level").replace(/[−–]/, "-");
    if (level && !/^[+-]?\d+(\.\d+)?(\s*dB)?$/i.test(level)) throw new UserError(`SFX plan: Level must be one number of dB, got '${col(row, "level")}'.`);
    rows.push({ time: Number(time), event: col(row, "event"), sound: SILENT.test(sound) ? null : stem(sound), level: level ? Number.parseFloat(level) : null });
  }
  return rows;
}

/** The <audio> clips of a composition file. */
export function parseClips(html: string): Clip[] {
  return [...html.replace(/<!--[\s\S]*?-->/g, "").matchAll(/<audio\b((?:"[^"]*"|'[^']*'|[^>"'])*)>/gi)].map(([, tag]) => {
    const attr = (name: string) => {
      const m = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(tag);
      return m ? m[1] ?? m[2] ?? m[3] : undefined;
    };
    const seconds = (name: string, missing: number | null) => {
      const value = attr(name)?.trim();
      return value === undefined ? missing : value !== "" && Number.isFinite(Number(value)) ? Number(value) : null;
    };
    return {
      id: attr("id") ?? "(no id)",
      src: attr("src") ?? "",
      start: seconds("data-start", 0),
      duration: seconds("data-duration", null),
      mediaStart: seconds("data-media-start", 0) ?? 0,
      volume: seconds("data-volume", 1) ?? 1,
    };
  });
}

const db = (volume: number) => (volume > 0 ? 20 * Math.log10(volume) : -Infinity);
const isSfx = (clip: Clip) => /(^|\/)assets\/sfx\//.test(clip.src);

const signed = (value: number) => `${value >= 0 ? "+" : "−"}${Math.abs(value).toFixed(1)}`;

/** What to do about an effect that is `off` dB away from its planned level. */
function volumeFix(volume: number, off: number): string {
  const wanted = volume * 10 ** (-off / 20);
  if (wanted <= 1) return `set data-volume="${wanted.toFixed(2)}"`;
  const short = 20 * Math.log10(wanted);
  if (short <= LEVEL_TOLERANCE) return 'set data-volume="1"';
  return `even data-volume="1" is ${short.toFixed(0)} dB short; choose a louder sound or lower the music`;
}

export async function checkSfx(store: Store, opts: { campaign: string; version: string }): Promise<{ lines: string[]; ok: boolean }> {
  const { campaign } = parseCampaign(opts.campaign);
  if (!VERSION.test(opts.version)) throw new UserError(`Version must look like v<N>-<slug>, e.g. v1-first-cut: '${opts.version}'`);
  const src = path.join(store.runDir(campaign, opts.version), "src");
  const index = path.join(src, "index.html");
  if (!isFile(index)) throw new UserError(`${store.rel(index)} not found; run \`motionmind init\` first.`);
  // A version with a different cut has its own plan; otherwise the campaign's plan holds for all.
  const plans = [`sfx-${opts.version}.md`, "sfx.md"].map((f) => path.join(store.campaignDir(campaign), "plan", f));
  const planFile = plans.find(isFile);
  if (!planFile) throw new UserError(`No SFX plan yet: write ${store.rel(plans[1])} (motionmind skill, references/sound.md) and get it approved first.`);

  const plan = parsePlan(fs.readFileSync(planFile, "utf8")).sort((a, b) => a.time - b.time);
  const clips = parseClips(fs.readFileSync(index, "utf8"));
  const file = (clip: Clip) => path.resolve(src, clip.src);
  const problems: string[] = [];

  const scenes = path.join(src, "compositions");
  for (const f of isDir(scenes) ? fs.readdirSync(scenes, { recursive: true }).map(String) : []) {
    if (f.endsWith(".html") && parseClips(fs.readFileSync(path.join(scenes, f), "utf8")).some(isSfx)) {
      problems.push(`compositions/${f} holds SFX; put them in index.html, where times are film times (not checked here)`);
    }
  }

  const placed: { clip: Clip; name: string; peak: number; lands: number; level: number }[] = [];
  for (const clip of clips.filter(isSfx)) {
    const name = path.posix.basename(clip.src);
    if (!isFile(file(clip))) problems.push(`${clip.id}: ${clip.src} does not exist`);
    else if (clip.start === null) problems.push(`${clip.id}: data-start must be a number of seconds`);
    else {
      // Only the part that plays: a single key cut from a long recording must not be judged by the loudest key.
      const hit = await measureHit(file(clip), clip.mediaStart, clip.duration ?? undefined);
      if (hit) placed.push({ clip, name, peak: hit.peak_s, lands: clip.start + hit.peak_s, level: hit.level_lufs + db(clip.volume) });
      else problems.push(`${clip.id}: ${name} is silent or cannot be read`);
    }
  }

  // Pair each planned sound with the nearest clip of that name, closest pairs first, so repeats do not swap places.
  const pairs = plan
    .flatMap((row) => placed.filter((p) => stem(p.name) === row.sound).map((p) => ({ row, p, off: p.lands - row.time })))
    .sort((a, b) => Math.abs(a.off) - Math.abs(b.off));
  const byRow = new Map<PlanRow, (typeof pairs)[number]>();
  const used = new Set<(typeof placed)[number]>();
  for (const pair of pairs) {
    if (byRow.has(pair.row) || used.has(pair.p)) continue;
    byRow.set(pair.row, pair);
    used.add(pair.p);
  }

  const beds = clips.filter((c) => !isSfx(c) && c.start !== null && c.volume > 0 && isFile(file(c)));
  /** Loudness of music and voice together in the 3 s around a film time, so that one drum beat does not decide it; null when neither plays. */
  const bedAt = async (time: number): Promise<number | null> => {
    let power = 0;
    for (const bed of beds) {
      const from = Math.max(bed.start!, time - 1.5);
      const to = Math.min(bed.duration === null ? Infinity : bed.start! + bed.duration, time + 1.5);
      if (to - from < 0.05) continue;
      const lufs = await stretchLufs(file(bed), from - bed.start! + bed.mediaStart, to - from);
      if (lufs !== null) power += toPower(lufs + db(bed.volume));
    }
    const lufs = power ? toLufs(power) : -Infinity;
    return lufs > -60 ? lufs : null;
  };
  // With effects alone the loudest planned one is the reference, on paper and in the clips.
  const levelled = [...byRow.values()].filter(({ row }) => row.level !== null);
  const loudest = { plan: Math.max(...levelled.map(({ row }) => row.level!)), clip: Math.max(...levelled.map(({ p }) => p.level)) };

  const table: string[] = [];
  for (const row of plan) {
    const at = `${row.time.toFixed(2).padStart(6)}s`;
    if (row.sound === null) {
      table.push(`  · ${at}  silent on purpose${row.event ? ` · ${row.event}` : ""}`);
      continue;
    }
    const pair = byRow.get(row);
    if (!pair) {
      table.push(`  ✗ ${at}  ${row.sound} · missing`);
      problems.push(`${row.sound} at ${row.time} s is in the plan but not in index.html`);
      continue;
    }
    const { p, off } = pair;
    const late = Math.abs(off) > TOLERANCE;
    // Measured where the sound belongs: a misplaced clip gets its time and its volume right in one go.
    const against = row.level === null ? null : beds.length ? await bedAt(row.time) : loudest.clip;
    const planned = beds.length ? row.level : row.level! - loudest.plan;
    const wrong = against !== null && Math.abs(p.level - against - planned!) > LEVEL_TOLERANCE;
    const level = against !== null ? `${signed(p.level - against)} dB to the ${beds.length ? "music" : "loudest effect"} (plan ${signed(planned!)})` : row.level === null ? "no Level in the plan" : "no music here, level not checked";
    table.push(`  ${late || wrong ? "✗" : "✓"} ${at}  ${row.sound} · lands ${p.lands.toFixed(2)}s · ${level}`);
    if (wrong) {
      const over = p.level - against - planned!;
      problems.push(`${p.clip.id}: ${row.sound} is ${Math.abs(over).toFixed(0)} dB ${over > 0 ? "louder" : "quieter"} than planned → ${volumeFix(p.clip.volume, over)}`);
    }
    if (late) {
      const start = row.time - p.peak;
      const fix = start >= 0 ? `set data-start="${start.toFixed(2)}"` : `its build-up needs ${p.peak.toFixed(2)} s; skip ${(-start).toFixed(2)} s of it with data-media-start, data-start="0"`;
      problems.push(`${p.clip.id}: ${row.sound} lands ${Math.abs(off).toFixed(2)} s ${off > 0 ? "late" : "early"} → ${fix}`);
    }
  }
  for (const p of placed) if (!used.has(p)) problems.push(`${p.clip.id}: ${p.name} at ${p.lands.toFixed(2)} s is not in the plan`);

  return {
    ok: !problems.length,
    lines: [
      `${store.rel(planFile)} ↔ ${store.rel(index)} · ${plan.filter((r) => r.sound).length} planned · ${placed.length} placed`,
      ...table,
      ...problems.map((p) => `✗ ${p}`),
      problems.length ? `${problems.length} problem(s) to fix.` : "Every planned sound is there, on time and at its level. Whether it fits, only a listener can say.",
    ],
  };
}
