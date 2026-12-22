import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { beforeEach, test, type TestContext } from "node:test";
import { codexArgs } from "../core/agent.ts";
import { attachmentProblem } from "../core/attachments.ts";
import { listChats, readChat } from "../core/chats.ts";
import { onPath } from "../core/media.ts";
import type { Store } from "../core/store.ts";
import { addPart, checkUploads, removeUpload } from "../core/uploads.ts";
import { newChat, sendMessage } from "../lib/agent-chat.ts";
import { tempDir, tempStore } from "./helpers.ts";

beforeEach(() => newChat());

const put = async (store: Store, name: string, data: Buffer) => (await addPart(store, { name, size: data.length, offset: 0, data })).file;
const uploads = (store: Store) => fs.readdirSync(store.path("shared/uploads")).filter((n) => n !== ".gitignore");

test("a file arrives in parts and appears only when it is complete, under a safe name", async (t) => {
  const store = tempStore(t);
  const first = await addPart(store, { name: "../Logo Kopi (final).PNG", size: 6, offset: 0, data: Buffer.from("abc") });
  assert.match(first.file, /^logo-kopi-final-[0-9a-f]{6}\.png$/);
  assert.equal(first.done, false);
  assert.throws(() => checkUploads(store, [first.file]), /is gone/);
  const last = await addPart(store, { name: "Logo Kopi (final).PNG", size: 6, offset: 3, file: first.file, data: Buffer.from("def") });
  assert.deepEqual(last, { file: first.file, done: true });
  assert.equal(fs.readFileSync(store.path("shared/uploads", first.file), "utf8"), "abcdef");
  assert.equal(fs.readFileSync(store.path("shared/uploads/.gitignore"), "utf8"), "*\n");
  assert.deepEqual(uploads(store), [first.file]);
  removeUpload(store, first.file);
  assert.deepEqual(uploads(store), []);
});

test("missing or extra parts, other file types and made-up names are refused and leave nothing", async (t) => {
  const store = tempStore(t);
  const begin = () => addPart(store, { name: "a.png", size: 6, offset: 0, data: Buffer.from("abc") });
  for (const [offset, data] of [[4, "ef"], [0.5, "x"], [3, "defg"], [3, ""]] as const) {
    const { file } = await begin();
    await assert.rejects(addPart(store, { name: "a.png", size: 6, offset, file, data: Buffer.from(data) }), /did not arrive completely/);
  }
  assert.deepEqual(uploads(store), []);
  await assert.rejects(put(store, "run.sh", Buffer.from("x")), /cannot be attached/);
  await assert.rejects(put(store, "page.html", Buffer.from("x")), /cannot be attached/);
  await assert.rejects(put(store, "a.png", Buffer.alloc(0)), /is empty/);
  assert.match(attachmentProblem("IMG_1.HEIC", 5)!, /JPG or PNG/);
  assert.match(attachmentProblem("a.mp4", 3 * 1024 ** 3)!, /2 GB/);
  for (const bad of ["../../registry.json", "registry.json", ".gitignore", "", null, 5]) {
    assert.throws(() => removeUpload(store, bad), /Unknown attachment/);
    assert.throws(() => checkUploads(store, [bad]), /Unknown attachment/);
  }
});

/** Fake agents that record what they were given. */
function fakeAgents(t: TestContext) {
  const dir = tempDir(t);
  for (const name of ["claude", "codex"])
    fs.writeFileSync(
      path.join(dir, name),
      `#!${process.execPath}\nlet input="";process.stdin.on("data",(d)=>input+=d).on("end",()=>{require("fs").writeFileSync(${JSON.stringify(path.join(dir, `${name}.json`))},JSON.stringify({args:process.argv.slice(2),input}));console.log(JSON.stringify({type:"result",is_error:false}));console.log(JSON.stringify({type:"turn.completed"}))});\n`,
      { mode: 0o755 },
    );
  const before = process.env.PATH;
  process.env.PATH = `${dir}${path.delimiter}${before}`;
  t.after(() => (process.env.PATH = before));
  return (name: string) => JSON.parse(fs.readFileSync(path.join(dir, `${name}.json`), "utf8")) as { args: string[]; input: string };
}

test("the agent is told where the attachments are, and they stay with the saved chat", { skip: process.platform === "win32" }, async (t) => {
  const store = tempStore(t);
  const given = fakeAgents(t);
  const logo = await put(store, "logo.png", Buffer.from("x"));
  const song = await put(store, "song.mp3", Buffer.from("x"));
  await sendMessage(store, { text: "", mode: "edit", agent: "claude", files: [logo, song] }).finished;
  assert.match(given("claude").input, new RegExp(`- shared/uploads/${logo}\\n- shared/uploads/${song}\\n`));
  const [{ id, title }] = listChats(store);
  assert.equal(title, `${logo}, ${song}`);
  assert.deepEqual(readChat(store, id).items[0], { id: 1, kind: "user", text: "", files: [logo, song] });

  newChat();
  await sendMessage(store, { text: "Use it", mode: "edit", agent: "codex", files: [logo, song] }).finished;
  assert.deepEqual(given("codex").args.filter((a) => a.startsWith("--image")), [`--image=${store.path("shared/uploads", logo)}`]);
  for (const files of [["nope-abcdef.png"], "x", Array(11).fill(logo)]) assert.throws(() => sendMessage(store, { text: "Hi", mode: "edit", agent: "codex", files }), /gone|at most/);
});

test("Codex gets pictures with a new and with a continued conversation", () => {
  const after = (args: string[]) => args.slice(args.indexOf("workspace-write") + 1);
  assert.deepEqual(after(codexArgs({ mode: "edit", images: ["/w/a.png"] })), ["--image=/w/a.png", "-"]);
  assert.deepEqual(after(codexArgs({ mode: "edit", session: "s1", images: ["/w/a.png"] })), ["resume", "--image=/w/a.png", "s1", "-"]);
});

test("a video comes with a picture of its frames, which goes when the video is removed", { skip: !onPath("ffmpeg") || !onPath("ffprobe") }, async (t) => {
  const store = tempStore(t);
  const source = path.join(tempDir(t), "clip.mp4");
  execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "testsrc=size=160x90:rate=10:duration=2", "-pix_fmt", "yuv420p", source]);
  const file = await put(store, "clip.mp4", fs.readFileSync(source));
  const frames = file.replace(".mp4", "-frames.jpg");
  assert.deepEqual(uploads(store).sort(), [frames, file].sort());
  removeUpload(store, file);
  assert.deepEqual(uploads(store), []);
  const broken = await put(store, "broken.mp4", Buffer.from("not a video"));
  assert.deepEqual(uploads(store), [broken]);
});
