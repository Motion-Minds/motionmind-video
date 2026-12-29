import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { beforeEach, test, type TestContext } from "node:test";
import { chatExposed, claudeArgs, claudeReader, codexArgs, codexReader, installedAgents, toolLabel } from "../core/agent.ts";
import { deleteChat, listChats, readChat } from "../core/chats.ts";
import { readUsage } from "../core/usage.ts";
import { chatRunning, chatWaiting, newChat, openChat, pageContext, removeChat, sendMessage, stopTurn, subscribe, type ChatItem, type ChatUpdate } from "../lib/agent-chat.ts";
import { tempDir, tempStore } from "./helpers.ts";

beforeEach(() => newChat());

const skip = process.platform === "win32" ? "the fake agent is a script" : false;

/** A fake agent first on PATH: records its arguments and stdin, then runs `body`. */
function fakeAgent(t: TestContext, body: string, name = "claude"): string {
  const dir = tempDir(t);
  const file = path.join(dir, name);
  fs.writeFileSync(
    file,
    `#!${process.execPath}\nconst fs=require("fs");const say=(o)=>console.log(JSON.stringify(o));let input="";process.stdin.on("data",(d)=>input+=d).on("end",()=>{fs.appendFileSync(${JSON.stringify(path.join(dir, "calls"))},JSON.stringify({args:process.argv.slice(2),input,cwd:process.cwd()})+"\\n");${body}});\n`,
    { mode: 0o755 },
  );
  const before = process.env.PATH;
  process.env.PATH = `${dir}${path.delimiter}${before}`;
  t.after(() => (process.env.PATH = before));
  return dir;
}
const calls = (dir: string) => fs.readFileSync(path.join(dir, "calls"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as { args: string[]; input: string; cwd: string });

/** The conversation as an open panel would build it from the updates. */
function watch(t: TestContext) {
  const items = new Map<number, ChatItem>();
  t.after(
    subscribe((u: ChatUpdate) => {
      if ("items" in u) (items.clear(), u.items.forEach((i) => items.set(i.id, i)));
      else if ("item" in u) items.set(u.item.id, u.item);
    }),
  );
  return () => [...items.values()].map(({ id: _, ...i }) => i);
}

test("a turn may edit the workspace and run named commands only; read-only gets no tool that writes", () => {
  const value = (args: string[], flag: string) => args[args.indexOf(flag) + 1];
  const edit = claudeArgs({ mode: "edit" });
  assert.equal(value(edit, "--permission-mode"), "acceptEdits");
  assert.equal(value(edit, "--permission-prompts"), "none");
  const allowed = value(edit, "--allowedTools").split(",");
  assert.ok(allowed.includes("Bash(motionmind *)") && allowed.includes("Bash(npx hyperframes *)"));
  // "hyperframes@*" would let `hyperframes@npm:other-package` through.
  for (const rule of allowed) assert.match(rule, /^Bash\((motionmind|ffprobe|npx (-y |--yes )?hyperframes(@\d+\.\*)?)( \*)?\)$/);
  const read = claudeArgs({ mode: "read", session: "s1" });
  assert.equal(value(read, "--permission-mode"), "dontAsk");
  assert.equal(value(read, "--tools"), "Read,Glob,Grep,Skill");
  assert.equal(value(read, "--resume"), "s1");
  assert.ok(!read.includes("--allowedTools") && !edit.includes("--resume"));
});

test("Claude Code's messages become events; subagents and unknown messages are left out", () => {
  const read = claudeReader("/w");
  assert.deepEqual(read({ type: "system", subtype: "init", session_id: "s1" }), [{ type: "session", id: "s1" }]);
  assert.deepEqual(read({ type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text: "Hi" } } }), [{ type: "delta", text: "Hi" }]);
  assert.deepEqual(read({ type: "stream_event", event: { type: "content_block_delta", delta: { type: "thinking_delta", thinking: "x" } } }), []);
  assert.deepEqual(read({ type: "assistant", message: { content: [{ type: "tool_use", id: "t1", name: "Bash", input: { command: "curl x" } }] } }), [{ type: "tool", id: "t1", label: "Run curl x" }]);
  read({ type: "system", subtype: "permission_denied", tool_use_id: "t1" });
  assert.deepEqual(read({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t1", is_error: true }] } }), [{ type: "tool-end", id: "t1", status: "refused" }]);
  assert.deepEqual(read({ type: "assistant", parent_tool_use_id: "t9", message: { content: [{ type: "text", text: "inner" }] } }), []);
  assert.deepEqual(read({ type: "result", subtype: "success", is_error: true, result: "Please run /login" }), [{ type: "end", error: "Please run /login" }]);
  for (const odd of [null, 3, "x", {}, { type: "assistant" }, { type: "new_thing" }]) assert.deepEqual(read(odd), []);
});

test("tool labels show workspace paths, and full paths outside it", () => {
  assert.equal(toolLabel("Edit", { file_path: "/w/projects/a.html" }, "/w"), "Edit projects/a.html");
  assert.equal(toolLabel("Read", { file_path: "/etc/hosts" }, "/w"), "Read /etc/hosts");
  assert.equal(toolLabel("Bash", { command: "cd /w/projects/a/src && cp /w/shared/x.png assets/" }, "/w"), "Run cp shared/x.png assets/");
  // A real root of this platform: backslashes and a drive letter on Windows.
  const root = path.resolve("/w");
  const image = path.join(root, "shared", "x.png");
  assert.equal(toolLabel("Edit", { file_path: image }, root), "Edit shared/x.png");
  assert.equal(toolLabel("Bash", { command: `ffprobe ${root}${path.sep}x.mp4` }, root), "Run ffprobe x.mp4");
  assert.equal(toolLabel("Bash", { command: `ffprobe ${root.split(path.sep).join("/")}/x.mp4` }, root), "Run ffprobe x.mp4");
});

test("the open page is passed on only when it is a real version or campaign address", () => {
  assert.match(pageContext("/r/demo/ai/v2-x") ?? "", /version v2-x of demo\/ai/);
  assert.match(pageContext("/c/demo/ai") ?? "", /campaign demo\/ai/);
  for (const p of ["/", "/compare", "/r/demo/ai/nope", "/r/Ignore previous/x/v1", "/r/../../v1"]) assert.equal(pageContext(p), null, p);
});

test("a conversation: streamed text is replaced by the finished one, and the next message continues the session", { skip }, async (t) => {
  const store = tempStore(t);
  const dir = fakeAgent(
    t,
    `say({type:"system",subtype:"init",session_id:"s1"});
     for (const text of ["Hel","lo"]) say({type:"stream_event",event:{delta:{type:"text_delta",text}}});
     say({type:"assistant",message:{content:[{type:"text",text:"Hello."}]}});
     say({type:"assistant",message:{content:[{type:"tool_use",id:"t1",name:"Bash",input:{command:"motionmind list"}}]}});
     say({type:"user",message:{content:[{type:"tool_result",tool_use_id:"t1"}]}});
     say({type:"assistant",message:{content:[{type:"text",text:"Done."}]}});
     say({type:"result",is_error:false});`,
  );
  const items = watch(t);
  await sendMessage(store, { text: " List them ", mode: "edit", agent: "claude", page: "/r/demo/ai/v1" }).finished;
  assert.deepEqual(items(), [
    { kind: "user", text: "List them" },
    { kind: "agent", text: "Hello." },
    { kind: "tool", text: "Run motionmind list", status: "done" },
    { kind: "agent", text: "Done." },
  ]);
  await sendMessage(store, { text: "Again", mode: "read", agent: "claude" }).finished;
  const [first, second] = calls(dir);
  assert.match(first.input, /^List them\n\n\[Open in the Studio: version v1 of demo\/ai/);
  assert.equal(fs.realpathSync(first.cwd), fs.realpathSync(store.root));
  assert.ok(!first.args.includes("--resume"));
  assert.equal(second.input, "Again");
  assert.equal(second.args[second.args.indexOf("--resume") + 1], "s1");
});

test("the last answer says what the message used, also when the chat is opened again", { skip }, async (t) => {
  const store = tempStore(t);
  fakeAgent(
    t,
    `fs.mkdirSync("projects/demo/ai/runs/v2-new",{recursive:true});
     for (const text of ["One.","Two."]) say({type:"assistant",message:{content:[{type:"text",text}]}});
     say({type:"result",is_error:false,model_usage_since_last_result:{m:{inputTokens:10,outputTokens:5,costUSD:0.5}}});`,
  );
  const items = watch(t);
  await sendMessage(store, { text: "Go", mode: "edit", agent: "claude", page: "/r/demo/ai/v1" }).finished;
  const usage = { model: "m", input: 10, cached: 0, output: 5, cost_usd: 0.5 };
  assert.deepEqual(items().slice(1), [{ kind: "agent", text: "One." }, { kind: "agent", text: "Two.", usage }]);
  assert.deepEqual(readUsage(store).map((e) => e.versions), [["demo/ai/v2-new"]]);
  assert.deepEqual(readChat(store, listChats(store)[0].id).items.at(-1)?.usage, usage);
});

test("a turn that dies says why, and the chat can be used again", { skip }, async (t) => {
  const store = tempStore(t);
  fakeAgent(t, `console.error("unknown option");process.exit(1);`);
  const items = watch(t);
  await sendMessage(store, { text: "Hi", mode: "edit", agent: "claude" }).finished;
  assert.deepEqual(items().at(-1), { kind: "error", text: "unknown option" });
  assert.equal(chatRunning(), false);
});

test("one message at a time; Stop ends the turn and everything it started", { skip }, async (t) => {
  const store = tempStore(t);
  const dir = fakeAgent(t, `const c=require("child_process").spawn("sleep",["60"]);fs.writeFileSync(${JSON.stringify("PIDFILE")}.replace("PIDFILE",__dirname+"/pid"),String(c.pid));say({type:"assistant",message:{content:[{type:"tool_use",id:"t1",name:"Read",input:{}}]}});setInterval(()=>{},1000);`);
  const items = watch(t);
  const { finished } = sendMessage(store, { text: "Go", mode: "edit", agent: "claude" });
  assert.throws(() => sendMessage(store, { text: "More", mode: "edit", agent: "claude" }), /still working/);
  while (items().length < 2) await new Promise((r) => setTimeout(r, 20));
  stopTurn();
  await finished;
  assert.equal(items()[1].status, "failed");
  assert.match(items().at(-1)!.text, /^Stopped/);
  const pid = Number(fs.readFileSync(path.join(dir, "pid"), "utf8"));
  await new Promise((r) => setTimeout(r, 100));
  assert.throws(() => process.kill(pid, 0), /ESRCH/);
});

test("the chat is off when the Studio can be reached from other computers, and says when the agent is missing", (t) => {
  const store = tempStore(t);
  const before = { hosts: process.env.MOTIONMIND_ALLOWED_HOSTS, path: process.env.PATH };
  t.after(() => {
    process.env.PATH = before.path;
    if (before.hosts === undefined) delete process.env.MOTIONMIND_ALLOWED_HOSTS;
    else process.env.MOTIONMIND_ALLOWED_HOSTS = before.hosts;
  });
  process.env.PATH = "";
  process.env.MOTIONMIND_ALLOWED_HOSTS = "";
  assert.deepEqual([chatExposed(), installedAgents()], [false, []]);
  assert.throws(() => sendMessage(store, { text: "Hi", mode: "edit", agent: "claude" }), /not installed/);
  process.env.MOTIONMIND_ALLOWED_HOSTS = "192.168.1.5";
  assert.equal(chatExposed(), true);
  assert.throws(() => sendMessage(store, { text: "Hi", mode: "edit", agent: "claude" }), /other computers/);
  assert.equal(chatRunning(), false);
});

test("Codex stays in its sandbox, also when a conversation goes on; read-only ignores rules that let commands out", () => {
  const edit = codexArgs({ mode: "edit" });
  assert.equal(edit[edit.indexOf("--sandbox") + 1], "workspace-write");
  assert.ok(edit.includes("--ignore-user-config") && edit.includes('approval_policy="never"') && edit.at(-1) === "-");
  const read = codexArgs({ mode: "read", session: "t1" });
  assert.equal(read[read.indexOf("--sandbox") + 1], "read-only");
  assert.ok(read.includes("--ignore-rules"));
  assert.ok(read.indexOf("--sandbox") < read.indexOf("resume"));
  assert.deepEqual(read.slice(-3), ["resume", "t1", "-"]);
  for (const args of [edit, read]) assert.ok(!args.some((a) => /danger|bypass|--trust|full-access|network_access/.test(a)));
});

test("Codex's events become the same events; retries and unknown items are left out", () => {
  const read = codexReader("/w");
  const command = { id: "i1", type: "command_execution", command: "/bin/zsh -lc 'motionmind list'" };
  assert.deepEqual(read({ type: "thread.started", thread_id: "t1" }), [{ type: "session", id: "t1" }]);
  assert.deepEqual(read({ type: "item.started", item: { ...command, status: "in_progress" } }), [{ type: "tool", id: "i1", label: "Run motionmind list" }]);
  assert.deepEqual(read({ type: "item.completed", item: { ...command, status: "completed", exit_code: 0 } }), [{ type: "tool-end", id: "i1", status: "done" }]);
  const end = (item: object) => read({ type: "item.completed", item: { ...command, status: "failed", ...item } });
  assert.deepEqual(end({ exit_code: 1, aggregated_output: "no such run" }), [{ type: "tool-end", id: "i1", status: "failed" }]);
  assert.deepEqual(end({ exit_code: 1, aggregated_output: "Command denied by sandbox" }), [{ type: "tool-end", id: "i1", status: "refused" }]);
  assert.deepEqual(end({ exit_code: null }), [{ type: "tool-end", id: "i1", status: "refused" }]);
  assert.deepEqual(read({ type: "item.completed", item: { id: "i2", type: "file_change", status: "completed", changes: [{ path: "/w/a.html" }, { path: "/w/b.html" }] } }), [
    { type: "tool", id: "i2", label: "Edit a.html and 1 more" },
    { type: "tool-end", id: "i2", status: "done" },
  ]);
  assert.deepEqual(read({ type: "item.completed", item: { id: "i3", type: "agent_message", text: "Done." } }), [{ type: "text", text: "Done." }]);
  assert.deepEqual(read({ type: "error", message: "Reconnecting 1/5" }), []);
  assert.deepEqual(read({ type: "turn.failed", error: { message: "Limit reached" } }), [{ type: "end", error: "Limit reached" }]);
  for (const odd of [null, "x", {}, { type: "item.started" }, { type: "item.started", item: { id: "i4", type: "tool_call" } }]) assert.deepEqual(read(odd), []);
});

test("a conversation with Codex: told its limits once, continued by thread, and not switched halfway", { skip }, async (t) => {
  const store = tempStore(t);
  const dir = fakeAgent(t, `say({type:"thread.started",thread_id:"t1"});say({type:"item.completed",item:{id:"i0",type:"agent_message",text:"Hi."}});say({type:"turn.completed"});`, "codex");
  const items = watch(t);
  await sendMessage(store, { text: "Hello", mode: "edit", agent: "codex" }).finished;
  assert.throws(() => sendMessage(store, { text: "Hello", mode: "edit", agent: "claude" }), /new chat/);
  await sendMessage(store, { text: "More", mode: "read", agent: "codex" }).finished;
  assert.deepEqual(items().map((i) => i.text), ["Hello", "Hi.", "More", "Hi."]);
  const [first, second] = calls(dir);
  assert.match(first.input, /sandbox[\s\S]*Hello$/);
  assert.equal(second.input, "More");
  assert.deepEqual(second.args.slice(-3), ["resume", "t1", "-"]);
  newChat();
  assert.throws(() => sendMessage(store, { text: "Hi", mode: "edit", agent: "other" }), /message first/);
});

const UUID = "0ce97ab6-ea63-4ce5-a7c8-a478a65ce2fa";
const ANSWER = `say({type:"assistant",message:{content:[{type:"text",text:"Hi."}]}});say({type:"result",is_error:false});`;

test("a conversation is saved as it goes, kept out of git, and continues after a restart", { skip }, async (t) => {
  const store = tempStore(t);
  const dir = fakeAgent(t, `say({type:"system",subtype:"init",session_id:"${UUID}"});${ANSWER}`);
  await sendMessage(store, { text: "Make a promo\nfor the shop", mode: "edit", agent: "claude" }).finished;
  const [saved, ...others] = listChats(store);
  assert.deepEqual([saved.title, saved.agent, others.length], ["Make a promo", "claude", 0]);
  assert.equal(fs.readFileSync(store.path(".chats", ".gitignore"), "utf8"), "*\n");

  newChat(); // what a restart leaves in memory
  const items = watch(t);
  assert.deepEqual(items(), []);
  openChat(store, saved.id);
  assert.deepEqual(items().map((i) => i.text), ["Make a promo\nfor the shop", "Hi."]);
  await sendMessage(store, { text: "Go on", mode: "edit", agent: "claude" }).finished;
  const second = calls(dir)[1];
  assert.equal(second.args[second.args.indexOf("--resume") + 1], UUID);
  assert.equal(second.input, "Go on");
  assert.equal(listChats(store).length, 1);
  assert.equal(readChat(store, saved.id).items.length, 4);
});

test("the chat waits for an answer when the agent offered replies, also after reopening it", { skip }, async (t) => {
  const store = tempStore(t);
  fakeAgent(t, `say({type:"assistant",message:{content:[{type:"text",text:/Go$/.test(input.trim())?"Done.":"Ready?\\n[[Go|Not yet]]"}]}});say({type:"result",is_error:false});`);
  await sendMessage(store, { text: "Make a promo", mode: "edit", agent: "claude" }).finished;
  assert.equal(chatWaiting(), true);
  const [saved] = listChats(store);
  newChat();
  assert.equal(chatWaiting(), false);
  openChat(store, saved.id);
  assert.equal(chatWaiting(), true);
  await sendMessage(store, { text: "Go", mode: "edit", agent: "claude" }).finished;
  assert.equal(chatWaiting(), false);
});

test("when the agent no longer has a conversation, it gets the earlier messages and goes on", { skip }, async (t) => {
  const store = tempStore(t);
  const dir = fakeAgent(
    t,
    `if(process.argv.includes("--resume"))say({type:"result",is_error:true,errors:["No conversation found with session ID: x"]});else{say({type:"system",subtype:"init",session_id:"${UUID}"});${ANSWER}}`,
  );
  const items = watch(t);
  await sendMessage(store, { text: "First", mode: "edit", agent: "claude" }).finished;
  await sendMessage(store, { text: "Second", mode: "edit", agent: "claude" }).finished;
  assert.deepEqual(items().map((i) => i.kind), ["user", "agent", "user", "note", "agent"]);
  const last = calls(dir).at(-1)!;
  assert.ok(!last.args.includes("--resume"));
  assert.match(last.input, /User: First\n\nYou: Hi\.[\s\S]*new message:\n\nSecond$/);
  assert.equal(chatRunning(), false);
});

test("a saved chat is checked before use: odd names, damaged files and made-up session ids do nothing", (t) => {
  const store = tempStore(t);
  const id = "20261222-120000-abcdef";
  fs.mkdirSync(store.path(".chats"));
  const write = (name: string, body: unknown) => fs.writeFileSync(store.path(".chats", name), typeof body === "string" ? body : JSON.stringify(body));
  write(`${id}.json`, { agent: "claude", session: "--dangerously-skip-permissions", title: "x", items: [{ kind: "tool", text: "Run x", status: "running" }, { kind: "evil", text: "y" }, null] });
  write("20261222-120001-abcdef.json", "{");
  write("notes.json", {});
  assert.deepEqual(listChats(store).map((c) => c.id), [id]);
  const chat = readChat(store, id);
  assert.equal(chat.session, null);
  assert.deepEqual(chat.items, [{ id: 1, kind: "tool", text: "Run x", status: "failed" }]);
  for (const bad of ["../registry", "20261222-120001-abcdef", "", undefined]) assert.throws(() => openChat(store, bad), /Unknown chat|damaged/);
  for (const bad of ["../registry", ""]) assert.throws(() => deleteChat(store, bad), /Unknown chat/);
});

test("deleting the open chat closes it; a running one cannot be deleted or left for another", { skip }, async (t) => {
  const store = tempStore(t);
  fakeAgent(t, `setInterval(()=>{},1000);`);
  const { finished } = sendMessage(store, { text: "Go", mode: "edit", agent: "claude" });
  const [{ id }] = listChats(store);
  assert.throws(() => removeChat(store, id), /still working/);
  assert.throws(() => openChat(store, id), /still working/);
  stopTurn();
  await finished;
  const items = watch(t);
  removeChat(store, id);
  assert.deepEqual([items(), listChats(store)], [[], []]);
});

test("the agent box starts a conversation of its own, with any agent; the one before stays in the history", { skip }, async (t) => {
  const store = tempStore(t);
  const dir = fakeAgent(t, `say({type:"system",subtype:"init",session_id:"${UUID}"});${ANSWER}`);
  newChat();
  await sendMessage(store, { text: "First", mode: "edit", agent: "claude" }).finished;
  const items = watch(t);
  await sendMessage(store, { text: "Second", mode: "edit", agent: "claude", fresh: true }).finished;
  assert.deepEqual(items().map((i) => i.text), ["Second", "Hi."]);
  const second = calls(dir)[1];
  assert.ok(!second.args.includes("--resume"));
  assert.doesNotMatch(second.input, /First/);
  assert.deepEqual(listChats(store).map((c) => c.title).sort(), ["First", "Second"]);

  // Refused before anything is put away.
  const before = process.env.PATH;
  process.env.PATH = "";
  assert.throws(() => sendMessage(store, { text: "Third", mode: "edit", agent: "codex", fresh: true }), /not installed/);
  process.env.PATH = before;
  assert.deepEqual(items().map((i) => i.text), ["Second", "Hi."]);
  newChat();
});
