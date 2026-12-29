import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test, { type TestContext } from "node:test";
import { archive, describeInspection, inspect, originallyMade } from "../core/archive.ts";
import { copyShared, onPath } from "../core/media.ts";
import { runCli, tempDir, tempStore } from "./helpers.ts";

const skip = !onPath("ffmpeg") || !onPath("ffprobe");
const ff = (...args: string[]) => execFileSync("ffmpeg", ["-v", "error", "-y", ...args]);
const day = (n: number) => new Date(Date.UTC(2025, 0, n, 12));
function clip(file: string, color: string, when: number) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  ff("-f", "lavfi", "-i", `color=${color}:s=180x320:d=1:r=10`, "-pix_fmt", "yuv420p", file);
  fs.utimesSync(file, day(when), day(when));
}
function picture(file: string, color: string) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  ff("-f", "lavfi", "-i", `color=${color}:s=80x100`, "-frames:v", "1", file);
}
const versions = (t: ReturnType<typeof tempStore>) => t.readRegistry().runs.map((r) => r.version);

test("scattered videos come in oldest first, with their date and place, and only once", { skip }, async (t: TestContext) => {
  const store = tempStore(t);
  const dir = tempDir(t);
  clip(path.join(dir, "new", "Promo Kopi (final).mp4"), "red", 20);
  clip(path.join(dir, "old", "teaser.mov"), "blue", 3);
  fs.copyFileSync(path.join(dir, "old", "teaser.mov"), path.join(dir, "teaser copy.mov"));
  clip(path.join(dir, "node_modules", "x.mp4"), "green", 1);
  fs.writeFileSync(path.join(dir, "notes.txt"), "x");
  picture(path.join(dir, "loose.png"), "red");
  const before = fs.readFileSync(path.join(dir, "old", "teaser.mov"));

  const seen = await inspect(store, [dir]);
  assert.deepEqual(seen.files.map((f) => path.basename(f.path)).sort(), ["Promo Kopi (final).mp4", "loose.png", "teaser copy.mov", "teaser.mov"]);
  assert.equal(seen.files.find((f) => f.path.endsWith("copy.mov"))?.same_as, path.join(dir, "old", "teaser.mov"));
  assert.match(describeInspection(seen)[0], /3 videos, 1 image, .* 1 already here or found twice/);
  assert.equal(store.readRegistry().runs.length, 0);

  const done = await archive(store, { campaign: "demo/old-work", files: [dir] });
  assert.deepEqual(versions(store), ["v1-teaser", "v2-promo-kopi-final"]);
  assert.match(done.lines.join("\n"), /1 image in these folders left out/);
  const [first] = store.readRegistry().runs;
  assert.equal(first.stage, "archived");
  assert.equal(first.title, "teaser");
  assert.deepEqual(first.source, { kind: "file", file: path.join(dir, "old", "teaser.mov"), file_mtime: day(3).toISOString() });
  assert.equal(originallyMade(first), day(3).getTime());
  assert.equal(first.params.prompt, undefined);
  assert.deepEqual(fs.readFileSync(path.join(dir, "old", "teaser.mov")), before);

  await archive(store, { campaign: "demo/other", files: [dir] });
  assert.equal(store.readRegistry().runs.length, 2);
  await assert.rejects(inspect(store, [store.root]), /in this workspace already/);
});

test("images: one version each, or together as one set", { skip }, async (t) => {
  const store = tempStore(t);
  const dir = tempDir(t);
  const files = ["a/1.png", "b/1.png", "a/10.png", "a/2.png"].map((f) => path.join(dir, f));
  files.forEach((f, n) => picture(f, ["red", "blue", "green", "white"][n]));
  await assert.rejects(archive(store, { campaign: "demo/set", files: [dir] }), /4 images found: name them, or add --together/);
  await archive(store, { campaign: "demo/set", files, together: true, title: "Carousel" });
  const [set] = store.readRegistry().runs;
  assert.equal(set.version, "v1-carousel");
  assert.deepEqual(set.artifacts.images?.map((f) => path.basename(f)), ["1.png", "2.png", "10.png", "1-2.png"]);
  await archive(store, { campaign: "demo/set", files, together: true });
  assert.equal(store.readRegistry().runs.length, 1);
  await archive(store, { campaign: "demo/set", files: [files[0]] });
  await archive(store, { campaign: "demo/set", files: [files[0]] });
  assert.deepEqual(versions(store), ["v1-carousel", "v2-1"]);
});

test("a broken file does not stop the rest, and stopping early can be continued", { skip }, async (t) => {
  const store = tempStore(t);
  const dir = tempDir(t);
  fs.writeFileSync(path.join(dir, "broken.mp4"), "not a video");
  fs.utimesSync(path.join(dir, "broken.mp4"), day(1), day(1));
  clip(path.join(dir, "one.mp4"), "red", 2);
  clip(path.join(dir, "two.mp4"), "blue", 3);
  const cut = await archive(store, { campaign: "demo/x", files: [path.join(dir, "one.mp4"), path.join(dir, "two.mp4")], maxMs: 1 });
  assert.match(cut.lines.join("\n"), /1 left\. Run the same command again/);
  const rest = await archive(store, { campaign: "demo/x", files: [dir] });
  assert.match(rest.lines.join("\n"), /broken\.mp4 was not saved/);
  assert.deepEqual(versions(store), ["v1-one", "v2-two"]);
  assert.deepEqual(fs.readdirSync(store.path("projects/demo/x/runs")).sort(), ["v1-one", "v2-two"]);
});

test("the newest render of a HyperFrames project brings its project along", { skip }, async (t) => {
  const store = tempStore(t);
  const dir = path.join(tempDir(t), "my-video");
  clip(path.join(dir, "renders", "a.mp4"), "red", 1);
  clip(path.join(dir, "renders", "b.mp4"), "blue", 2);
  clip(path.join(dir, "assets", "footage.mp4"), "green", 2);
  fs.writeFileSync(path.join(dir, "index.html"), '<div data-composition-id="x" data-width="180" data-height="320"></div>');
  const seen = await inspect(store, [path.dirname(dir)]);
  assert.deepEqual(seen.projects, [{ path: dir, renders: 2 }]);
  assert.equal(seen.files.length, 2);
  await archive(store, { campaign: "demo/hf", files: [dir] });
  assert.deepEqual(store.readRegistry().runs.map((r) => Boolean(r.artifacts.src)), [false, true]);
});

test("a copy is writable and the same, also of a read-only file", async (t) => {
  const dir = tempDir(t);
  fs.writeFileSync(path.join(dir, "a"), "hello", { mode: 0o444 });
  await copyShared(path.join(dir, "a"), path.join(dir, "b"));
  assert.equal(fs.readFileSync(path.join(dir, "b"), "utf8"), "hello");
  if (process.platform === "darwin") fs.writeFileSync(path.join(dir, "b"), "changed");
  assert.equal(fs.readFileSync(path.join(dir, "a"), "utf8"), "hello");
});

test("the CLI inspects and archives", { skip }, (t) => {
  const store = tempStore(t);
  const dir = tempDir(t);
  clip(path.join(dir, "my clip.mp4"), "red", 5);
  const env = { MOTIONMIND_STORE: store.root };
  assert.match(runCli(["inspect", dir], env).stdout, /1 video, 0 images[\s\S]*2025-01-05 .*my clip\.mp4/);
  const done = runCli(["archive", path.join(dir, "my clip.mp4"), "--campaign", "demo/cli"], env);
  assert.equal(done.code, 0, done.stderr);
  assert.match(done.stdout, /\+ \/r\/demo\/cli\/v1-my-clip[\s\S]*Copied 1 version into demo\/cli/);
  assert.match(runCli(["archive", "/nope.mp4", "--campaign", "demo/cli"], env).stderr, /Not found/);
});
