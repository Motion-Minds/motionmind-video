import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { type TestContext } from "node:test";
import { protectFolder, readSettings, setSounds, unprotectFolder } from "../core/settings.ts";
import { UserError } from "../core/store.ts";
import { runCli, tempDir, tempStore } from "./helpers.ts";

function noEnv(t: TestContext) {
  const before = process.env.MOTIONMIND_SFX;
  delete process.env.MOTIONMIND_SFX;
  t.after(() => before !== undefined && (process.env.MOTIONMIND_SFX = before));
}

test("folders are protected and released, and other keys of the file stay", (t) => {
  noEnv(t);
  const store = tempStore(t);
  const file = store.path("motionmind.config.json");
  const dir = tempDir(t);
  fs.writeFileSync(file, JSON.stringify({ private_terms: ["x"], protected_repos: ["/gone/app"] }));
  protectFolder(store, ` ${dir} `);
  assert.deepEqual(readSettings(store).protected, [{ path: "/gone/app", exists: false }, { path: dir, exists: true }]);
  assert.throws(() => store.assertWritable(path.join(dir, "a.mp4")), /read-only/);
  assert.throws(() => protectFolder(store, dir), /already/);
  unprotectFolder(store, "/gone/app");
  assert.throws(() => unprotectFolder(store, "/gone/app"), /not in the list/);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), { private_terms: ["x"], protected_repos: [dir] });
});

test("a folder that cannot be protected is refused", (t) => {
  const store = tempStore(t);
  for (const [value, message] of [["", /Enter a folder/], ["my-app", /full path/], [path.join(store.root, "nope"), /no folder/], [store.root, /This workspace/], [path.dirname(store.root), /This workspace/], [path.parse(store.root).root, /This workspace/]] as const) {
    assert.throws(() => protectFolder(store, value), (err: Error) => err instanceof UserError && message.test(err.message), value);
  }
  assert.equal(fs.existsSync(store.path("motionmind.config.json")), false);
  protectFolder(store, fs.mkdtempSync(path.join(store.root, "inside-")));
});

test("the sound library: a folder, or empty for the default", (t) => {
  noEnv(t);
  const store = tempStore(t);
  const dir = tempDir(t);
  fs.writeFileSync(path.join(dir, "catalog.json"), JSON.stringify({ version: 1, updated_at: "", sounds: [{}, {}] }));
  setSounds(store, dir);
  assert.deepEqual(readSettings(store).sounds, { configured: dir, fixed: false, folder: dir, count: 2, problem: null });
  fs.rmSync(dir, { recursive: true });
  assert.match(readSettings(store).sounds.problem ?? "", /not found/);
  setSounds(store, "");
  assert.equal(readSettings(store).sounds.configured, "");
  assert.ok(readSettings(store).sounds.count > 0 || fs.existsSync(path.join(os.homedir(), ".motionmind", "sfx")));
});

test("a broken file is reported and never overwritten", (t) => {
  noEnv(t);
  const store = tempStore(t);
  const file = store.path("motionmind.config.json");
  fs.writeFileSync(file, "{oops");
  assert.match(readSettings(store).problem ?? "", /not valid JSON/);
  assert.throws(() => setSounds(store, ""), /not valid JSON/);
  assert.equal(fs.readFileSync(file, "utf8"), "{oops");
});

test("the CLI cannot change settings", (t) => {
  assert.notEqual(runCli(["settings"], { MOTIONMIND_STORE: tempStore(t).root }).code, 0);
});
