import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { generationParams, readSidecar } from "../core/generation.ts";
import { onPath } from "../core/media.ts";
import { logImages, scanTracked, track } from "../core/runs.ts";
import { UserError } from "../core/store.ts";
import { makeRun, runCli, seedRegistry, tempDir, tempStore } from "./helpers.ts";

const skip = !(onPath("ffmpeg") && onPath("ffprobe")) && "ffmpeg not installed";

function ffmpeg(input: string, file: string, ...extra: string[]) {
  const res = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", input, ...extra, file]);
  assert.equal(res.status, 0, String(res.stderr));
}
const makeClip = (file: string) => ffmpeg("testsrc=d=1:s=64x64:r=10", file, "-pix_fmt", "yuv420p");
const sidecar = (dir: string, name: string, data: unknown) => fs.writeFileSync(path.join(dir, `${name}.gen.json`), typeof data === "string" ? data : JSON.stringify(data));

test("generation params: blanks are left out, long seeds keep every digit, cost becomes a number", () => {
  assert.deepEqual(generationParams({ model: " veo-3 ", prompt: "", seed: "18446744073709551615", cost_usd: "0.35" }), { model: "veo-3", seed: "18446744073709551615", cost_usd: 0.35 });
  assert.deepEqual(generationParams({ seed: 0, cost_usd: 0 }), { seed: "0", cost_usd: 0 });
});

test("a bad seed or cost is refused", () => {
  for (const bad of [{ seed: "abc" }, { seed: 1.5 }, { seed: 2 ** 60 }, { cost_usd: "free" }, { cost_usd: -1 }, { cost_usd: true }]) {
    assert.throws(() => generationParams(bad), UserError, JSON.stringify(bad));
  }
});

test("a sidecar keeps its usable keys and names the ones it ignores", (t) => {
  const dir = tempDir(t);
  sidecar(dir, "clip", { model: "veo-3", seed: "x", cost: 1 });
  const res = readSidecar(path.join(dir, "clip.mp4"));
  assert.deepEqual(res.params, { model: "veo-3" });
  assert.equal(res.warnings.length, 2);
  assert.match(res.warnings.join("\n"), /seed ignored[\s\S]*unknown key 'cost'/);
  sidecar(dir, "broken", "{");
  assert.match(readSidecar(path.join(dir, "broken.mp4")).warnings[0], /not a JSON object/);
  assert.deepEqual(readSidecar(path.join(dir, "none.mp4")), { params: {}, warnings: [] });
});

test("log records the flags; they win over the sidecar", { skip }, (t) => {
  const store = tempStore(t);
  const dir = tempDir(t);
  const clip = path.join(dir, "clip.mp4");
  makeClip(clip);
  sidecar(dir, "clip", { model: "veo-3", seed: 7, cost_usd: 0.5 });
  const prompt = path.join(dir, "prompt.txt");
  fs.writeFileSync(prompt, "A cup of coffee,\nslow push-in\n");
  const env = { MOTIONMIND_STORE: store.root, HOME: tempDir(t) };
  const res = runCli(["log", clip, "--campaign", "acme/ai", "--prompt-file", prompt, "--seed", "42"], env);
  assert.equal(res.code, 0, res.stderr);
  const { model, prompt: text, seed, cost_usd } = store.readRegistry().runs[0].params;
  assert.deepEqual({ model, text, seed, cost_usd }, { model: "veo-3", text: "A cup of coffee,\nslow push-in", seed: "42", cost_usd: 0.5 });

  const bad = runCli(["log", clip, "--campaign", "acme/ai", "--cost", "free"], env);
  assert.equal(bad.code, 1);
  assert.match(bad.stderr, /Cost must be a number/);
  assert.equal(store.readRegistry().runs.length, 1);
});

test("autolog reads the sidecar, and a broken one does not lose the render", { skip }, async (t) => {
  const store = tempStore(t);
  const dir = tempDir(t);
  track(store, { dir, campaign: "acme/ai", backfill: true });
  const old = new Date(Date.now() - 60_000);
  for (const [name, data] of [["a", { model: "kling" }], ["b", "{"]] as const) {
    const clip = path.join(dir, `${name}.mp4`);
    ffmpeg(`color=c=${name === "a" ? "red" : "blue"}:d=1:s=64x64:r=10`, clip, "-pix_fmt", "yuv420p");
    fs.utimesSync(clip, old, old);
    sidecar(dir, name, data);
  }
  const results = await scanTracked(store);
  assert.deepEqual(store.readRegistry().runs.map((r) => [r.title, r.params.model]), [["a", "kling"], ["b", undefined]]);
  assert.match(results[1].lines.join("\n"), /Warning: b\.gen\.json/);
});

test("a single image takes its sidecar too", { skip }, async (t) => {
  const store = tempStore(t);
  const dir = tempDir(t);
  ffmpeg("color=c=navy:s=108x135", path.join(dir, "cover.png"), "-frames:v", "1");
  sidecar(dir, "cover", { model: "imagen" });
  await logImages(store, { campaign: "acme/covers", source: path.join(dir, "cover.png") });
  assert.equal(store.readRegistry().runs[0].params.model, "imagen");
});

test("list --json and compare --json print parseable entries and the changed fields", (t) => {
  const store = tempStore(t);
  seedRegistry(store, [
    makeRun({ run_id: "a-b-v1", project: "a/b", version: "v1", params: { aspect: "9:16", model: "veo-3", prompt: "one\ntwo" } }),
    makeRun({ run_id: "a-b-v2", project: "a/b", version: "v2", params: { aspect: "9:16", model: "veo-3", prompt: "three" } }),
    makeRun({ run_id: "c-d-v1", project: "c/d", version: "v1" }),
  ]);
  const env = { MOTIONMIND_STORE: store.root, HOME: tempDir(t) };
  const list = JSON.parse(runCli(["list", "--campaign", "a/b", "--json"], env).stdout);
  assert.deepEqual(list.map((r: { run_id: string }) => r.run_id), ["a-b-v1", "a-b-v2"]);
  const cmp = JSON.parse(runCli(["compare", "a-b-v1", "a-b-v2", "--json"], env).stdout);
  assert.deepEqual([cmp.a.params.prompt, cmp.b.version, cmp.changed], ["one\ntwo", "v2", ["run_id", "params.prompt"]]);
  // In the table a multi-line prompt stays on its row.
  assert.match(runCli(["compare", "a-b-v1", "a-b-v2"], env).stdout, /params\.prompt +one two +three +≠/);
});
