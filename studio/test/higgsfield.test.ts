import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test, { type TestContext } from "node:test";
import { account, generate, generateArgs, price, recent, save } from "../core/higgsfield.ts";
import { fieldsOf, initialValues, missingFields, type HfModel } from "../core/higgsfield-form.ts";
import { onPath, run } from "../core/media.ts";
import { readClips } from "../core/usage.ts";
import { runCli, tempDir, tempStore } from "./helpers.ts";

const posix = { skip: process.platform === "win32" && "needs POSIX scripts" };
const media = { skip: posix.skip || ((!onPath("ffmpeg") || !onPath("ffprobe")) && "needs ffmpeg") };
const JOB = "0fa38989-843a-4e15-ba50-0941f9224b21";
const MODEL: HfModel = {
  job_type: "seedance", display_name: "Seedance", type: "video",
  params: [
    { name: "aspect_ratio", type: "string", default: "16:9", enum: ["16:9", "9:16"] },
    { name: "duration", type: "integer", default: 5 },
    { name: "generate_audio", type: "boolean", default: true },
    { name: "mode", type: "string", default: "t2v", enum: ["t2v", "omni_reference"] },
    { name: "image_references", type: "array", default: null },
    { name: "draft_job_id", type: "string|null", default: null },
    { name: "start_image", type: "object|null", default: null },
    { name: "prompt", type: "string", default: null, required: true },
  ],
};

/** A `higgsfield` that answers by its first two words and notes every call. */
function fake(t: TestContext, answers: Record<string, string>): () => string[] {
  const dir = tempDir(t);
  const log = path.join(dir, "calls");
  const cases = Object.entries({ "model get": `echo '${JSON.stringify(MODEL)}'`, ...answers }).map(([k, v]) => `"${k}") ${v};;`).join("\n");
  fs.writeFileSync(path.join(dir, "higgsfield"), `#!/bin/sh\nprintf '%s\\n' "$*" >> "${log}"\ncase "$1 $2" in\n${cases}\nesac\n`, { mode: 0o755 });
  const before = process.env.PATH;
  process.env.PATH = `${dir}${path.delimiter}${before}`;
  t.after(() => (process.env.PATH = before));
  return () => (fs.existsSync(log) ? fs.readFileSync(log, "utf8").trim().split("\n") : []);
}
const NO_WORKSPACE = "echo 'Error: No workspace selected.' >&2; exit 4";
const job = (over: object = {}) => ({ id: JOB, job_type: "seedance_2_6", display_name: "Seedance 2.6", status: "completed", created_at: "2026-01-01T00:00:00Z", result_url: "https://cdn.example/a.mp4", params: { prompt: "a red cup", seed: 42 }, ...over });

test("the form shows what a person can fill in, prompt first, and says what it cannot give", () => {
  assert.deepEqual(fieldsOf(MODEL).map((f) => [f.name, f.kind]), [["prompt", "text"], ["aspect_ratio", "choice"], ["duration", "number"], ["generate_audio", "switch"], ["mode", "choice"]]);
  assert.deepEqual(missingFields(MODEL), []);
  assert.deepEqual(missingFields({ params: [{ name: "video_references", type: "array", required: true }] }), ["video_references"]);
});

test("a link fills in only what the model has, and a first frame switches the mode", () => {
  assert.deepEqual(initialValues(MODEL, { prompt: "x", aspect_ratio: "2:1", other: "y", start_image: "/etc/hosts" }), { prompt: "x", aspect_ratio: "16:9", duration: "5", generate_audio: "true", mode: "t2v" });
  const v = initialValues(MODEL, { aspect_ratio: "9:16", start_image: JOB });
  assert.deepEqual([v.aspect_ratio, v.start_image, v.mode], ["9:16", JOB, "omni_reference"]);
});

test("arguments: only known settings, and never a local file", () => {
  assert.deepEqual(generateArgs(MODEL, { prompt: "--wait", duration: "5", aspect_ratio: "9:16", folder_id: "z" }), ["seedance", "--prompt=--wait", "--aspect_ratio=9:16"]);
  for (const [values, message] of [
    [{ prompt: "@/etc/hosts" }, /cannot start with @/],
    [{ prompt: "  @secret.json" }, /cannot start with @/],
    [{ prompt: "" }, /required/],
    [{ prompt: "x", aspect_ratio: "1:1" }, /one of/],
    [{ prompt: "x", duration: "long" }, /number/],
    [{ prompt: "x", start_image: "/home/me/photo.png" }, /First frame|first frame/],
  ] as const) assert.throws(() => generateArgs(MODEL, values), message);
});

test("connection: missing, signed out, no workspace, ready; the email stays inside", posix, async (t) => {
  await t.test("missing", async (t) => {
    const before = process.env.PATH;
    process.env.PATH = tempDir(t);
    t.after(() => (process.env.PATH = before));
    assert.deepEqual(await account(), { state: "missing" });
  });
  await t.test("signed out", async (t) => {
    fake(t, { "account status": NO_WORKSPACE, "workspace list": "printf 'Error: request failed\\nHint: Run: hf auth login\\n' >&2; exit 2" });
    assert.deepEqual(await account(), { state: "signed-out" });
  });
  await t.test("workspace", async (t) => {
    fake(t, { "account status": NO_WORKSPACE, "workspace list": `echo '[{"id":"${JOB}","name":null}]'` });
    assert.deepEqual(await account(), { state: "workspace", workspaces: [{ id: JOB, name: "Private" }] });
  });
  await t.test("ready", async (t) => {
    fake(t, { "account status": `echo '{"credits":958,"email":"someone@example.com","subscription_plan_type":"plus"}'` });
    assert.deepEqual(await account(), { state: "ready", credits: 958, plan: "plus" });
  });
});

test("nothing is generated unless the agreed price still holds", posix, async (t) => {
  const store = tempStore(t);
  const calls = fake(t, { "generate cost": `echo '{"credits":35}'`, "generate create": `echo '[{"id":"${JOB}"}]'` });
  const req = { model: "seedance", values: { prompt: "x" } };
  assert.equal(await price(req), 35);
  for (const credits of [2, undefined, "35"]) await assert.rejects(generate(store, { ...req, credits }), /now costs 35 credits/);
  assert.equal(calls().filter((c) => c.startsWith("generate create")).length, 0);
  assert.deepEqual(await generate(store, { ...req, credits: 35, campaign: "acme/launch" }), { jobs: [JOB] });
  assert.deepEqual(readClips(store).map((c) => [c.project, c.version, c.model, c.credits]), [["acme/launch", null, "Seedance", 35]]);
  assert.equal(calls().filter((c) => c.startsWith("generate create")).length, 1);
});

test("an unclear answer after starting warns against paying twice", posix, async (t) => {
  fake(t, { "generate cost": `echo '{"credits":35}'`, "generate create": "echo oops" });
  await assert.rejects(generate(tempStore(t), { model: "seedance", values: { prompt: "x" }, credits: 35 }), /may have started/);
});

test("the CLI cannot spend credits", posix, (t) => {
  const calls = fake(t, {});
  for (const sub of ["generate", "create"]) {
    const r = runCli(["higgsfield", sub], { MOTIONMIND_STORE: tempDir(t) });
    assert.equal(r.code, 1);
    assert.match(r.stderr, /in the Studio/);
  }
  assert.deepEqual(calls(), []);
});

test("a finished generation becomes a version once, with how it was made", media, async (t) => {
  const store = tempStore(t);
  const clip = path.join(tempDir(t), "clip.mp4");
  await run("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "color=red:s=90x160:d=1:r=10", "-pix_fmt", "yuv420p", clip]);
  fake(t, { "generate get": `echo '${JSON.stringify(job())}'`, "generate list": `echo '${JSON.stringify([job()])}'`, "account transactions": `echo '${JSON.stringify({ items: [{ action: "spend", credits: -35, display_name: "Seedance 2.6", created_at: "2026-01-01T00:00:00.050Z" }] })}'` });
  t.mock.method(globalThis, "fetch", async () => new Response(fs.readFileSync(clip)));
  assert.equal((await recent(store))[0].href, null);
  const r = await save(store, { job: JOB, campaign: "acme/launch" });
  assert.equal(r.href, "/r/acme/launch/v1-seedance-2-6");
  const [saved] = store.readRegistry().runs;
  assert.deepEqual([saved.stage, saved.title, saved.params.model, saved.params.prompt, saved.params.seed, saved.params.higgsfield_job], ["staging", "a red cup", "Seedance 2.6", "a red cup", "42", JOB]);
  assert.equal(saved.params.credits, 35);
  // Saved before its payment was known: the next look at the generations fills it in.
  store.updateRegistry((reg) => void delete reg.runs[0].params.credits);
  const [again] = await recent(store);
  assert.deepEqual([again.href, again.credits, store.readRegistry().runs[0].params.credits], [r.href, 35, 35]);
  assert.deepEqual(readClips(store).map((c) => [c.version, c.credits]), [["v1-seedance-2-6", 35]]);
  await assert.rejects(save(store, { job: JOB, campaign: "acme/launch" }), /Already saved/);
  // Deleted: what it cost stays with the project.
  store.updateRegistry((reg) => void (reg.runs = []));
  assert.deepEqual(readClips(store).map((c) => [c.project, c.version, c.credits]), [["acme/launch", null, 35]]);
});

test("two saved at the same time get their own numbers", media, async (t) => {
  const store = tempStore(t);
  const still = path.join(tempDir(t), "still.png");
  await run("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "color=red:s=90x160", "-frames:v", "1", still]);
  const other = JOB.replace("0fa3", "1fa3");
  const image = (id: string) => JSON.stringify(job({ id, result_url: "https://cdn.example/a.png" }));
  fake(t, { "generate get": `case "$3" in ${JOB}) echo '${image(JOB)}';; *) echo '${image(other)}';; esac` });
  t.mock.method(globalThis, "fetch", async () => new Response(fs.readFileSync(still)));
  const made = await Promise.all([JOB, other].map((id) => save(store, { job: id, campaign: "acme/launch" })));
  assert.deepEqual(made.map((r) => /v\d+/.exec(r.href!)![0]).sort(), ["v1", "v2"]);
  assert.equal(store.readRegistry().runs[0].source?.file, null);
});

test("what cannot be saved leaves nothing behind", posix, async (t) => {
  const store = tempStore(t);
  const fetched = t.mock.method(globalThis, "fetch", async () => new Response("no", { status: 500 }));
  for (const [over, message] of [
    [{ status: "in_progress", result_url: null }, /still making/],
    [{ result_url: "https://cdn.example/a.glb" }, /Only videos/],
    [{ result_url: "http://cdn.example/a.mp4" }, /no result/],
    [{}, /could not be downloaded/],
  ] as const) {
    fake(t, { "generate get": `echo '${JSON.stringify(job(over))}'` });
    await assert.rejects(save(store, { job: JOB, campaign: "acme/launch" }), message);
  }
  assert.equal(fetched.mock.callCount(), 1);
  assert.equal(store.readRegistry().runs.length, 0);
  assert.equal(fs.existsSync(store.path("projects", "acme")), false);
});
