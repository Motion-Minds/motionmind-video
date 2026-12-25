// Version numbering without a name, the autolog heartbeat, and cancelling a render.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { RenderCancelled } from "../core/hyperframes.ts";
import { renderRun } from "../core/runs.ts";
import { versionName } from "../core/naming.ts";
import { AUTOLOG_FILE, autologStatus, beatAutolog, clearAutolog, pidAlive, nextVersionNumber, VERSION, type Store } from "../core/store.ts";
import { tempDir, tempStore } from "./helpers.ts";

const runsDir = (store: Store) => store.path("projects", "demo", "x", "runs");
const addRuns = (store: Store, ...versions: string[]) => {
  for (const v of versions) fs.mkdirSync(path.join(runsDir(store), v), { recursive: true });
};

test("a new version gets the campaign's next free number, whatever is typed as its name", (t) => {
  const store = tempStore(t);
  const named = (name: string) => versionName(nextVersionNumber(store, "demo/x"), name);
  assert.equal(named(""), "v1");
  addRuns(store, "v1-first-cut", "v5-late");
  assert.equal(named("Summer promo!"), "v6-summer-promo");
  assert.equal(named("v1-summer"), "v6-summer");
  for (const nothing of ["", " ", "-", "v1", "v1-"]) assert.equal(named(nothing), "v6", nothing);
  for (const name of ["Summer promo!", "--a--", "é", "v2v3"]) assert.match(named(name), VERSION);
});

test("autolog reads as running only while its process lives and beats", (t) => {
  const store = tempStore(t);
  assert.deepEqual(autologStatus(store), { running: false });
  const started = new Date().toISOString();
  beatAutolog(store, started, 2);
  const s = autologStatus(store);
  assert.ok(s.running);
  assert.equal(s.since, started);
  // A beat older than ten minutes counts as stopped even though this PID is alive.
  assert.deepEqual(autologStatus(store, Date.now() + 11 * 60_000), { running: false });
  // A dead PID counts as stopped (a crash leaves the file behind).
  const beat = JSON.parse(fs.readFileSync(store.path(AUTOLOG_FILE), "utf8"));
  fs.writeFileSync(store.path(AUTOLOG_FILE), JSON.stringify({ ...beat, pid: 2 ** 22 + 12345 }));
  assert.deepEqual(autologStatus(store), { running: false });
});

test("a heartbeat never throws: a missing store folder is created, an unwritable one is skipped", (t) => {
  const root = path.join(tempDir(t), "not", "yet", "there");
  const store = { root, path: (...p: string[]) => path.join(root, ...p) } as unknown as Store;
  assert.doesNotThrow(() => beatAutolog(store, new Date().toISOString(), 2));
  assert.ok(autologStatus(store).running);
  const file = path.join(tempDir(t), "a-file");
  fs.writeFileSync(file, "");
  const blocked = { root: path.join(file, "store"), path: (...p: string[]) => path.join(file, "store", ...p) } as unknown as Store;
  assert.doesNotThrow(() => beatAutolog(blocked, new Date().toISOString(), 2));
  assert.deepEqual(autologStatus(blocked), { running: false });
});

test("clearing the heartbeat leaves another loop's file alone", (t) => {
  const store = tempStore(t);
  beatAutolog(store, new Date().toISOString(), 2);
  clearAutolog(store);
  assert.equal(fs.existsSync(store.path(AUTOLOG_FILE)), false);
  fs.writeFileSync(store.path(AUTOLOG_FILE), JSON.stringify({ pid: process.pid + 1, started_at: "", beat_at: "", interval_s: 2 }));
  clearAutolog(store);
  assert.equal(fs.existsSync(store.path(AUTOLOG_FILE)), true);
});

/** A fake `npx` that starts a long-lived grandchild (as the real CLI starts a browser) and writes its PID. */
function hangingNpx(t: TestContext, pidFile: string): string {
  const bin = tempDir(t);
  fs.writeFileSync(path.join(bin, "npx"), `#!/bin/sh\nsleep 60 &\necho $! > "${pidFile}"\nwait\n`, { mode: 0o755 });
  return bin;
}

test("cancelling a render stops the whole process tree and changes nothing", { skip: process.platform === "win32" && "needs a POSIX fake npx" }, async (t) => {
  const store = tempStore(t);
  const runDir = path.join(runsDir(store), "v1-x");
  fs.mkdirSync(path.join(runDir, "src"), { recursive: true });
  fs.writeFileSync(path.join(runDir, "src", "index.html"), '<div data-composition-id="main" data-width="64" data-height="64"></div>\n');
  fs.writeFileSync(path.join(runDir, "video.mp4"), "old");
  const pidFile = path.join(tempDir(t), "grandchild.pid");
  const before = process.env.PATH;
  process.env.PATH = `${hangingNpx(t, pidFile)}${path.delimiter}${before}`;
  t.after(() => {
    process.env.PATH = before;
  });

  const controller = new AbortController();
  const rendering = renderRun(store, { campaign: "demo/x", version: "v1-x", signal: controller.signal });
  for (let i = 0; i < 100 && !fs.existsSync(pidFile); i++) await new Promise((r) => setTimeout(r, 50));
  const grandchild = Number(fs.readFileSync(pidFile, "utf8"));
  controller.abort();

  await assert.rejects(rendering, (err: Error) => err instanceof RenderCancelled && /video\.mp4 is unchanged/.test(err.message));
  assert.equal(fs.readFileSync(path.join(runDir, "video.mp4"), "utf8"), "old");
  assert.equal(fs.existsSync(path.join(runDir, "cache", "render.mp4")), false);
  for (let i = 0; i < 40 && pidAlive(grandchild); i++) await new Promise((r) => setTimeout(r, 50));
  assert.equal(pidAlive(grandchild), false, "the CLI's child process must not outlive the cancel");
});
