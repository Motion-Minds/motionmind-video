import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { scanTracked, track } from "../core/runs.ts";
import { nextVersionNumber, UserError, type RegistryRun, type Store } from "../core/store.ts";
import { deleteVersion, listTrash, pinned, purgeVersion, restoreVersion, setPinned } from "../core/tidy.ts";
import { makeRun, runCli, seedRegistry, tempDir, tempStore } from "./helpers.ts";

const campaign = "demo/ad";
const dirOf = (version: string) => `projects/${campaign}/runs/${version}`;

/** v1 (staging), v2 (production) and v3 (never logged), each with a video. */
function workspace(t: TestContext, over: Partial<RegistryRun> = {}): Store {
  const store = tempStore(t);
  for (const v of ["v1-a", "v2-b", "v3-c"]) {
    fs.mkdirSync(store.path(dirOf(v)), { recursive: true });
    fs.writeFileSync(store.path(dirOf(v), "video.mp4"), `video ${v}`);
  }
  seedRegistry(store, [
    makeRun({ run_id: "demo-ad-v1", project: campaign, version: "v1-a", run_dir: dirOf("v1-a"), title: "First", ...over }),
    makeRun({ run_id: "demo-ad-v2", project: campaign, version: "v2-b", run_dir: dirOf("v2-b"), stage: "production" }),
  ]);
  return store;
}
const ids = (store: Store) => store.readRegistry().runs.map((r) => r.run_id);

test("a deleted version leaves the lists and comes back exactly as it was", (t) => {
  const store = workspace(t);
  setPinned(store, { campaign, version: "v1-a" }, true);
  const before = store.readRegistry().runs;
  const { trashId } = deleteVersion(store, { campaign, version: "v1-a" });
  assert.equal(fs.existsSync(store.path(dirOf("v1-a"))), false);
  assert.deepEqual(ids(store), ["demo-ad-v2"]);
  assert.equal(pinned(store).size, 0);
  assert.deepEqual(listTrash(store).map((i) => [i.id, i.campaign, i.version, i.title]), [[trashId, campaign, "v1-a", "First"]]);

  restoreVersion(store, trashId);
  assert.equal(fs.readFileSync(store.path(dirOf("v1-a"), "video.mp4"), "utf8"), "video v1-a");
  assert.deepEqual(store.readRegistry().runs, before);
  assert.deepEqual([...pinned(store)], [dirOf("v1-a")]);
  assert.deepEqual(listTrash(store), []);
  assert.match(fs.readFileSync(store.path("projects", campaign, "LOG.md"), "utf8"), /delete v1-a[^]*restore v1-a/);
});

test("a version that was never logged can be deleted, restored and pinned too", (t) => {
  const store = workspace(t);
  setPinned(store, { campaign, version: "v3-c" }, true);
  setPinned(store, { campaign, version: "v3-c" }, false);
  assert.equal(pinned(store).size, 0);
  restoreVersion(store, deleteVersion(store, { campaign, version: "v3-c" }).trashId);
  assert.ok(fs.existsSync(store.path(dirOf("v3-c"), "video.mp4")));
  assert.deepEqual(ids(store), ["demo-ad-v1", "demo-ad-v2"]);
});

test("production, an open editor and paths to somewhere else are refused and change nothing", (t) => {
  const store = workspace(t);
  fs.writeFileSync(store.path(dirOf("v1-a"), ".editing.json"), JSON.stringify({ pid: process.pid, port: 1, url: "http://localhost:1", started_at: "2026-01-01 00:00" }));
  assert.throws(() => deleteVersion(store, { campaign, version: "v1-a" }), /open in HyperFrames/);
  assert.throws(() => deleteVersion(store, { campaign, version: "v2-b" }), /in production/);
  for (const version of ["..", "../../..", "", ".", "a/b", "v9-gone"]) assert.throws(() => deleteVersion(store, { campaign, version }), UserError);
  assert.throws(() => deleteVersion(store, { campaign: "../..", version: "v1-a" }), UserError);
  for (const id of ["..", "", "../projects", "nope"]) {
    assert.throws(() => purgeVersion(store, id), UserError);
    assert.throws(() => restoreVersion(store, id), UserError);
  }
  assert.deepEqual(ids(store), ["demo-ad-v1", "demo-ad-v2"]);
  assert.deepEqual(fs.readdirSync(store.path("projects", campaign, "runs")), ["v1-a", "v2-b", "v3-c"]);
  assert.deepEqual(listTrash(store), []);
});

test("a number in the trash is not used again, and a taken place keeps the version in the trash", (t) => {
  const store = workspace(t);
  const { trashId } = deleteVersion(store, { campaign, version: "v3-c" });
  assert.equal(nextVersionNumber(store, campaign), 4);
  assert.equal(nextVersionNumber(store, "demo/other"), 1);
  fs.mkdirSync(store.path(dirOf("v3-c")));
  assert.throws(() => restoreVersion(store, trashId), /already has a v3-c/);
  assert.equal(listTrash(store).length, 1);
  purgeVersion(store, trashId);
  assert.deepEqual(listTrash(store), []);
  assert.ok(fs.existsSync(store.path(dirOf("v3-c")))); // only the deleted one is gone
});

test("autolog does not bring back a deleted version of a tracked project", async (t) => {
  const project = tempDir(t);
  const file = path.join(project, "out.mp4");
  fs.writeFileSync(file, "a render");
  const hash = createHash("sha256").update("a render").digest("hex");
  const store = workspace(t, { hashes: { mp4_sha256: hash }, source: { kind: "tracked", dir: project, file, file_mtime: "earlier" } });
  track(store, { dir: project, campaign, backfill: true });
  fs.utimesSync(file, new Date(Date.now() - 60_000), new Date(Date.now() - 60_000));
  const { trashId } = deleteVersion(store, { campaign, version: "v1-a" });
  assert.deepEqual(await scanTracked(store), []);
  assert.deepEqual(store.readConfig().tracked.length, 1);
  restoreVersion(store, trashId);
  assert.deepEqual(store.readConfig().deleted_renders, []);
});

test("the CLI has no delete: the agent chat may run every motionmind command", () => {
  for (const command of ["delete", "trash", "purge"]) assert.notEqual(runCli([command]).code, 0);
  assert.doesNotMatch(runCli(["--help"]).stdout, /motionmind (delete|trash|purge)/);
});
