import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { withLock, writeAtomic } from "../core/store.ts";
import { tempDir, tempStore } from "./helpers.ts";

const deadPid = () => spawnSync(process.execPath, ["-e", ""]).pid!;

test("withLock retries when the holder releases between EEXIST and the owner read", (t) => {
  const lock = path.join(tempDir(t), ".registry.lock");
  fs.writeFileSync(lock, String(process.ppid));
  const real = fs.readFileSync;
  let first = true;
  t.mock.method(fs, "readFileSync", function (this: unknown, ...args: Parameters<typeof fs.readFileSync>) {
    if (args[0] === lock && first) {
      first = false;
      fs.rmSync(lock);
    }
    return real.apply(fs, args);
  });
  assert.equal(withLock(lock, () => 42), 42);
  assert.equal(fs.existsSync(lock), false);
});

test("a dead holder's lock is removed", (t) => {
  const lock = path.join(tempDir(t), ".registry.lock");
  fs.writeFileSync(lock, String(deadPid()));
  assert.equal(withLock(lock, () => "ok"), "ok");
  assert.equal(fs.existsSync(lock), false);
});

test("a waiter that saw a dead PID does not remove the lock another waiter has just taken", (t) => {
  const lock = path.join(tempDir(t), ".registry.lock");
  const dead = deadPid();
  const other = String(process.ppid); // a live process standing in for the faster waiter
  fs.writeFileSync(lock, String(dead));
  const realRead = fs.readFileSync;
  const realRm = fs.rmSync;
  let reads = 0;
  const removedWhileOtherHeld: string[] = [];
  t.mock.method(fs, "readFileSync", function (this: unknown, ...args: Parameters<typeof fs.readFileSync>) {
    if (args[0] !== lock) return realRead.apply(fs, args);
    reads++;
    const out = realRead.apply(fs, args);
    // Right after this waiter reads the dead PID, the faster waiter steals the stale lock and takes it.
    if (reads === 1) fs.writeFileSync(lock, other);
    // A few polls later the faster waiter releases it.
    if (reads === 4) realRm(lock, { force: true });
    return out;
  });
  t.mock.method(fs, "rmSync", function (this: unknown, ...args: Parameters<typeof fs.rmSync>) {
    if (args[0] === lock && fs.existsSync(lock) && String(realRead(lock, "utf8")) === other) removedWhileOtherHeld.push("x");
    return realRm.apply(fs, args);
  });
  assert.equal(withLock(lock, () => "ok"), "ok");
  assert.deepEqual(removedWhileOtherHeld, []);
});

const eperm = () => Object.assign(new Error("EPERM: operation not permitted"), { code: "EPERM" });

function setPlatform(t: TestContext, platform: string) {
  const original = Object.getOwnPropertyDescriptor(process, "platform")!;
  Object.defineProperty(process, "platform", { ...original, value: platform });
  t.after(() => Object.defineProperty(process, "platform", original));
}

/** The first `times` attempts to create `lock` fail as they do on Windows while another process deletes the file. */
function refuseCreate(t: TestContext, lock: string, platform: string, times: number) {
  setPlatform(t, platform);
  const real = fs.writeFileSync;
  t.mock.method(fs, "writeFileSync", function (this: unknown, ...args: Parameters<typeof fs.writeFileSync>) {
    if (args[0] === lock && times-- > 0) throw eperm();
    return real.apply(fs, args);
  });
}

test("on Windows, withLock waits for a lock file that is being deleted", (t) => {
  const lock = path.join(tempDir(t), ".registry.lock");
  refuseCreate(t, lock, "win32", 2);
  assert.equal(withLock(lock, () => 42), 42);
  assert.equal(fs.existsSync(lock), false);
});

test("elsewhere, EPERM is a real permission problem and is thrown at once", (t) => {
  const lock = path.join(tempDir(t), ".registry.lock");
  refuseCreate(t, lock, "linux", 1);
  assert.throws(() => withLock(lock, () => 42), { code: "EPERM" });
});

test("concurrent processes never lose a registry update", async (t) => {
  const store = tempStore(t);
  const dir = tempDir(t);
  const worker = path.join(dir, "worker.mjs");
  fs.writeFileSync(worker, `import { Store } from ${JSON.stringify(new URL("../core/store.ts", import.meta.url).href)};
const s = new Store(process.argv[2]);
for (let i = 0; i < 100; i++) s.updateRegistry((r) => { r.runs.push({ run_id: process.pid + "-" + i }); });`);
  const kids = Array.from({ length: 4 }, () => spawn(process.execPath, [worker, store.root], { stdio: ["ignore", "ignore", "pipe"] }));
  const codes = await Promise.all(kids.map((k) => new Promise<number | null>((resolve) => { k.stderr.resume(); k.on("exit", resolve); })));
  assert.deepEqual(codes, [0, 0, 0, 0]);
  assert.equal(store.readRegistry().runs.length, 400);
});

test("on Windows, writeAtomic waits while another process reads the file", (t) => {
  setPlatform(t, "win32");
  const f = path.join(tempDir(t), "x.json");
  const real = fs.renameSync;
  let refusals = 2;
  t.mock.method(fs, "renameSync", (from: string, to: string) => {
    if (refusals-- > 0) throw eperm();
    real(from, to);
  });
  writeAtomic(f, "{}\n");
  assert.equal(fs.readFileSync(f, "utf8"), "{}\n");
});

test("a write that cannot replace the file throws and removes its temp file", (t) => {
  setPlatform(t, "linux");
  const dir = tempDir(t);
  t.mock.method(fs, "renameSync", () => {
    throw eperm();
  });
  assert.throws(() => writeAtomic(path.join(dir, "x.json"), "{}\n"), { code: "EPERM" });
  assert.deepEqual(fs.readdirSync(dir), []);
});

test("writeAtomic leaves no temp file", (t) => {
  const dir = tempDir(t);
  const f = path.join(dir, "x.json");
  writeAtomic(f, "{}\n");
  assert.equal(fs.readFileSync(f, "utf8"), "{}\n");
  assert.deepEqual(fs.readdirSync(dir), ["x.json"]);
});
