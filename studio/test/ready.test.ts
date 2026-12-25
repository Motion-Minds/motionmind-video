// The computer checks behind `motionmind doctor` and the Studio's "set up first" list.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { signInState } from "../core/agent.ts";
import { computerChecks, renderChecks, type Check } from "../core/checks.ts";
import type { Store } from "../core/store.ts";
import { needs } from "../lib/ready.ts";
import { tempDir, tempStore } from "./helpers.ts";

const posix = { skip: process.platform === "win32" && "needs POSIX scripts" };
const OK = "echo ok 1.0";
const HF_OK = `case "$*" in *doctor*) echo "✓ Chrome cache"; echo "✗ TTS (Kokoro) Not installed (optional)"; echo "✗ Docker running Not running";; *) echo 0.8.214;; esac`;

/** Only these programs are on PATH, and the home folder is empty. */
function computer(t: TestContext, programs: Record<string, string>): Store {
  const bin = tempDir(t);
  for (const [name, body] of Object.entries(programs)) fs.writeFileSync(path.join(bin, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  const before = { PATH: process.env.PATH, HOME: process.env.HOME };
  Object.assign(process.env, { PATH: bin, HOME: tempDir(t) });
  t.after(() => void Object.assign(process.env, before));
  return tempStore(t);
}
const missing = (checks: Check[], opts?: { chat: boolean }) => needs(checks, opts).map((n) => n.id);

test("a new computer lists what stops a video first, ffmpeg once", posix, async (t) => {
  const store = computer(t, {});
  const checks = await computerChecks(store);
  assert.deepEqual(missing(checks), ["ffmpeg", "agent", "skill"]);
  assert.deepEqual(missing(checks, { chat: false }), ["ffmpeg", "skill"]);
  for (const n of needs(checks)) assert.ok(n.command || n.links?.length, `${n.id} says what to do`);
  assert.deepEqual(missing(await renderChecks(store.root)), ["hyperframes"]);
});

test("nothing is listed when everything is there; HyperFrames' optional extras do not count", posix, async (t) => {
  const store = computer(t, { ffmpeg: OK, ffprobe: OK, npx: HF_OK, claude: `echo '{ "loggedIn": true, "email": "someone@example.com" }'` });
  fs.mkdirSync(store.path(".agents", "skills", "motionmind"), { recursive: true });
  fs.writeFileSync(store.path(".agents", "skills", "motionmind", "SKILL.md"), "");
  const checks = [...(await computerChecks(store)), ...(await renderChecks(store.root))];
  assert.deepEqual(missing(checks), []);
  assert.doesNotMatch(JSON.stringify(checks), /someone@example\.com/);
});

test("signed out is reported only when no installed agent can work", posix, async (t) => {
  const out = `echo '{ "loggedIn": false }'; exit 1`;
  const signin = async (programs: Record<string, string>) => needs(await computerChecks(computer(t, programs))).find((n) => n.id === "signin")?.command;
  assert.equal(await signin({ claude: out }), "claude auth login");
  assert.equal(await signin({ codex: "echo 'Not logged in' >&2; exit 1" }), "codex login");
  assert.equal(await signin({ claude: out, codex: "echo 'Logged in using ChatGPT'" }), undefined);
  assert.equal(await signin({ claude: out, gemini: OK }), undefined);
  assert.equal(await signin({ claude: "echo 'unknown command' >&2; exit 1" }), undefined, "an older version that cannot tell");
});

test("each agent has its own state, and doctor's line names them", posix, async (t) => {
  const store = computer(t, { claude: `echo '{ "loggedIn": true, "email": "someone@example.com" }'`, codex: "echo 'Not logged in' >&2; exit 1" });
  assert.deepEqual([await signInState("claude"), await signInState("codex")], ["in", "out"]);
  const line = (await computerChecks(store)).find((c) => c.id === "signin");
  assert.deepEqual([line?.ok, line?.detail], [true, "claude yes, codex no → codex login"]);
  computer(t, { claude: "echo 'unknown command' >&2; exit 1", codex: "echo 'Logged in using ChatGPT' >&2" });
  assert.deepEqual([await signInState("claude"), await signInState("codex")], ["unknown", "in"]);
  computer(t, {});
  assert.equal(await signInState("claude"), "unknown");
});

test("a missing Chrome comes with its command, another render problem with HyperFrames' own words", { skip: posix.skip || (process.platform === "linux" && process.arch === "arm64" && "no Chrome download there") }, async (t) => {
  const store = computer(t, { npx: `case "$*" in *doctor*) echo "✗ Chrome Not found"; echo "✗ FFmpeg Not found"; echo "✗ Disk 0.1 GB free"; exit 1;; *) echo 0.8.214;; esac` });
  const list = needs(await renderChecks(store.root));
  assert.deepEqual(list.map((n) => n.id), ["render", "chrome"]);
  assert.match(list[1].command ?? "", /hyperframes@[\d.]+ browser ensure/);
  assert.equal(list[0].why, "✗ Disk 0.1 GB free");
});
