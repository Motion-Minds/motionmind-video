import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { measureHit } from "../core/loudness.ts";
import { onPath } from "../core/media.ts";
import { parseClips, parsePlan } from "../core/sfx-check.ts";
import type { Store } from "../core/store.ts";
import { runCli, STUDIO, tempDir, tempStore } from "./helpers.ts";

process.env.MOTIONMIND_PACKAGE_DIR ??= STUDIO;
const skip = !(onPath("ffmpeg") && onPath("ffprobe")) && "ffmpeg not on PATH";
const ffmpeg = (...args: string[]) => execFileSync("ffmpeg", ["-v", "error", "-y", ...args]);
const PLAN = "| Time | Event | Sound | Level | Why |\n|---|---|---|---|---|\n";

/** A version whose index.html holds `audio`, with the bundled whoosh (peak 0.29 s) and click copied in. */
function version(store: Store, plan: string, audio: string) {
  const dir = store.campaignDir("acme/promo");
  const src = path.join(store.runDir("acme/promo", "v1-a"), "src");
  fs.mkdirSync(path.join(src, "assets", "sfx"), { recursive: true });
  fs.mkdirSync(path.join(src, "assets", "audio"), { recursive: true });
  fs.mkdirSync(path.join(dir, "plan"), { recursive: true });
  fs.copyFileSync(path.join(STUDIO, "sfx", "Whooshes", "whoosh-soft.ogg"), path.join(src, "assets", "sfx", "whoosh-soft.ogg"));
  fs.copyFileSync(path.join(STUDIO, "sfx", "Clicks", "click.ogg"), path.join(src, "assets", "sfx", "click.ogg"));
  fs.writeFileSync(path.join(dir, "plan", "sfx.md"), `# Plan\n\n${PLAN}${plan}`);
  fs.writeFileSync(path.join(src, "index.html"), `<div id="root">${audio}</div>`);
  return { dir, src, check: () => runCli(["sfx", "check", "acme/promo", "v1-a"], { MOTIONMIND_STORE: store.root, MOTIONMIND_SFX: path.join(STUDIO, "sfx") }) };
}

const clip = (id: string, file: string, start: string, more = "") => `<audio id="${id}" class="clip" src="assets/${file}" data-start="${start}" ${more}></audio>`;

test("the plan table gives times, sounds and silent moments", () => {
  assert.deepEqual(parsePlan(`intro\n\n${PLAN}| 2.00 | cut | \`Whooshes/Whoosh-Soft.ogg\` | -3 | x |\n| 4.5 s | cards | — | | |\n\n| Time | Sound |`), [
    { time: 2, event: "cut", sound: "whoosh-soft", level: -3 },
    { time: 4.5, event: "cards", sound: null, level: null },
  ]);
  assert.throws(() => parsePlan(`${PLAN}| 1-2 | cut | click | | |`), /one number of seconds/);
  assert.deepEqual(["+3", "−4.5 dB", ""].map((l) => parsePlan(`${PLAN}| 1 | cut | click | ${l} | |`)[0].level), [3, -4.5, null]);
  assert.throws(() => parsePlan(`${PLAN}| 1 | cut | click | soft | |`), /Level must be one number of dB/);
  assert.throws(() => parsePlan("no table"), /columns Time and Sound/);
});

test("audio clips are read whatever the attribute order, comments are not", () => {
  const [a, b, ...rest] = parseClips(`<!-- <audio src="old.wav"> --><audio data-volume='0.5' src="a>b.wav" id=x\n data-start="1.5"></audio><audio id="y" src="c.wav" data-start="intro + 2">`);
  assert.deepEqual(a, { id: "x", src: "a>b.wav", start: 1.5, duration: null, mediaStart: 0, volume: 0.5 });
  assert.equal(b.start, null);
  assert.equal(rest.length, 0);
});

test("the loudest moment is found and loudness matches a known tone", { skip }, async (t) => {
  const dir = tempDir(t);
  const file = path.join(dir, "late.wav");
  ffmpeg("-f", "lavfi", "-i", "sine=1000:d=0.2", "-af", "adelay=700:all=1", file);
  const hit = await measureHit(file);
  assert.ok(hit && Math.abs(hit.peak_s - 0.71) < 0.02, `peak at ${hit?.peak_s}`);
  // ffmpeg's sine peaks at -18 dBFS: -21 LUFS on a mono meter, -18 played on both sides, the same as a stereo copy.
  assert.ok(Math.abs(hit.level_lufs + 18) < 0.5, `level ${hit.level_lufs}`);
  const stereo = path.join(dir, "stereo.wav");
  ffmpeg("-i", file, "-af", "pan=stereo|c0=c0|c1=c0", stereo);
  assert.equal((await measureHit(stereo))?.level_lufs, hit.level_lufs);
  const silent = path.join(dir, "silent.wav");
  ffmpeg("-f", "lavfi", "-i", "anullsrc=d=0.3", "-t", "0.3", silent);
  assert.equal(await measureHit(silent), null);
});

test("scan measures the user's library and list shows it", { skip }, (t) => {
  const lib = tempDir(t);
  fs.mkdirSync(path.join(lib, "Pops"));
  ffmpeg("-f", "lavfi", "-i", "sine=1000:d=0.2", "-af", "adelay=300:all=1", path.join(lib, "Pops", "late.wav"));
  const env = { MOTIONMIND_STORE: tempDir(t), MOTIONMIND_SFX: lib };
  assert.equal(runCli(["sfx", "scan"], env).code, 0);
  assert.match(runCli(["sfx", "list"], env).stdout, /pops\/late\s+0\.50s\s+peak 0\.3\ds\s+-1\d\.\d LUFS/);
  const catalog = path.join(lib, "catalog.json");
  fs.writeFileSync(catalog, fs.readFileSync(catalog, "utf8").replace(/\s*"(peak_s|level_lufs)": [^,]+,/g, ""));
  assert.match(runCli(["sfx", "list"], env).stdout, /peak \?[\s\S]*run `motionmind sfx scan`/);
});

test("a sound placed by its peak passes; one started at the cut is late", { skip }, (t) => {
  const plan = "| 2.00 | cut | whoosh-soft | | |\n| 3 | cards | — | | |\n";
  const good = version(tempStore(t), plan, clip("s1", "sfx/whoosh-soft.ogg", "1.71")).check();
  assert.equal(good.code, 0, good.stdout + good.stderr);
  assert.match(good.stdout, /silent on purpose/);
  const late = version(tempStore(t), plan, clip("s1", "sfx/whoosh-soft.ogg", "2")).check();
  assert.equal(late.code, 1);
  assert.match(late.stdout, /s1: whoosh-soft lands 0\.29 s late → set data-start="1\.71"/);
});

test("an effect away from its planned level is a problem that comes with the volume to set", { skip }, (t) => {
  const v = version(tempStore(t), "| 2 | cut | whoosh-soft | -3 | |\n", "");
  ffmpeg("-f", "lavfi", "-i", "anoisesrc=d=5:a=0.05:seed=1", path.join(v.src, "assets", "audio", "music.wav"));
  const write = (volume: string) => fs.writeFileSync(path.join(v.src, "index.html"), clip("m", "audio/music.wav", "0") + clip("s1", "sfx/whoosh-soft.ogg", "1.71", `data-volume="${volume}"`));
  write("1");
  const loud = v.check();
  assert.equal(loud.code, 1);
  const fix = /s1: whoosh-soft is \d+ dB louder than planned → set data-volume="([\d.]+)"/.exec(loud.stdout)?.[1];
  assert.ok(fix, loud.stdout);
  write(fix);
  assert.equal(v.check().code, 0);
  write("0.01");
  assert.match(v.check().stdout, /quieter than planned/);
});

test("a misplaced clip gets the volume for where it belongs", { skip }, (t) => {
  // Loud music until 5 s, quiet after: the clip sits in the loud part, the plan wants it in the quiet one.
  const v = version(tempStore(t), "| 8 | cut | whoosh-soft | -3 | |\n", "");
  ffmpeg("-f", "lavfi", "-i", "anoisesrc=d=10:a=0.1:seed=1", "-af", "volume='if(lt(t,5),1,0.1)':eval=frame", path.join(v.src, "assets", "audio", "music.wav"));
  const write = (start: string, volume: string) => fs.writeFileSync(path.join(v.src, "index.html"), clip("m", "audio/music.wav", "0") + clip("s1", "sfx/whoosh-soft.ogg", start, `data-volume="${volume}"`));
  write("1", "0.5");
  const out = v.check().stdout;
  const [, volume] = /set data-volume="([\d.]+)"/.exec(out) ?? [], [, start] = /set data-start="([\d.]+)"/.exec(out) ?? [];
  assert.ok(volume && start, out);
  write(start, volume);
  assert.equal(v.check().code, 0);
});

test("with effects alone, levels are compared with the loudest one", { skip }, (t) => {
  // Same file twice: 12 dB apart is a quarter of the volume.
  const plan = "| 2 | cut | whoosh-soft | 0 | |\n| 6 | cut | whoosh-soft | -12 | |\n";
  const clips = (second: string) => clip("s1", "sfx/whoosh-soft.ogg", "1.71", 'data-volume="0.8"') + clip("s2", "sfx/whoosh-soft.ogg", "5.71", `data-volume="${second}"`);
  assert.equal(version(tempStore(t), plan, clips("0.2")).check().code, 0);
  assert.match(version(tempStore(t), plan, clips("0.8")).check().stdout, /s2: whoosh-soft is 12 dB louder than planned → set data-volume="0\.20"/);
});

test("check without a plan says what to write", (t) => {
  const store = tempStore(t);
  const v = version(store, "", "");
  fs.rmSync(path.join(v.dir, "plan", "sfx.md"));
  const res = v.check();
  assert.equal(res.code, 1);
  assert.match(res.stderr, /write projects\/acme\/promo\/plan\/sfx\.md/);
});

test("missing, unplanned and scene-level sounds are problems", { skip }, (t) => {
  const v = version(tempStore(t), "| 2 | cut | whoosh-soft | | |\n", clip("s1", "sfx/click.ogg", "1") + clip("s2", "sfx/gone.wav", "5"));
  fs.mkdirSync(path.join(v.src, "compositions"));
  fs.writeFileSync(path.join(v.src, "compositions", "hook.html"), clip("s3", "sfx/click.ogg", "0"));
  const res = v.check();
  assert.equal(res.code, 1);
  assert.match(res.stdout, /whoosh-soft at 2 s is in the plan but not in index\.html/);
  assert.match(res.stdout, /s1: click\.ogg at 1\.01 s is not in the plan/);
  assert.match(res.stdout, /s2: assets\/sfx\/gone\.wav does not exist/);
  assert.match(res.stdout, /compositions\/hook\.html holds SFX/);
});

test("a volume that is nearly enough at 1 is simply 1, a sound that is far too quiet needs another one", { skip }, (t) => {
  const lines = (level: number) => {
    const v = version(tempStore(t), `| 2 | cut | mine | ${level} | |\n`, clip("m", "audio/music.wav", "0") + clip("a", "sfx/mine.wav", "2", 'data-volume="0.5"'));
    ffmpeg("-f", "lavfi", "-i", "anoisesrc=d=8:a=0.05:seed=1", path.join(v.src, "assets", "audio", "music.wav"));
    ffmpeg("-f", "lavfi", "-i", "anoisesrc=d=0.2:a=0.05:seed=2", path.join(v.src, "assets", "sfx", "mine.wav"));
    return v.check().stdout;
  };
  assert.match(lines(2), /a: mine is \d+ dB quieter than planned → set data-volume="1"/);
  assert.match(lines(12), /even data-volume="1" is 1\d dB short/);
});

test("a Level is not judged where no music plays, nor when none is given", { skip }, (t) => {
  const v = version(tempStore(t), "| 2 | cut | whoosh-soft | | |\n| 8 | cut | whoosh-soft | -3 | |\n", clip("m", "audio/music.wav", "0") + clip("a", "sfx/whoosh-soft.ogg", "1.71") + clip("b", "sfx/whoosh-soft.ogg", "7.71"));
  ffmpeg("-f", "lavfi", "-i", "anoisesrc=d=4:a=0.05:seed=1", path.join(v.src, "assets", "audio", "music.wav"));
  const res = v.check();
  assert.equal(res.code, 0, res.stdout + res.stderr);
  assert.match(res.stdout, /no Level in the plan[^]*no music here, level not checked/);
});
