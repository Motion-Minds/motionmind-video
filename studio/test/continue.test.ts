import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { chatText, continueCommand, continueMessage, TERMINAL_AGENTS } from "../lib/continue.ts";
import { importMessage } from "../lib/prompts.ts";
import { tempDir } from "./helpers.ts";

const about = { campaign: "demo/promo", version: "v2-cut" };

test("the command opens the agent in the workspace with one message, whatever the folder is called", { skip: process.platform === "win32" }, (t) => {
  const root = path.join(fs.realpathSync(tempDir(t)), "it's $(touch hacked) `x` \"y\"");
  const bin = tempDir(t);
  fs.mkdirSync(root);
  for (const a of TERMINAL_AGENTS) fs.writeFileSync(path.join(bin, a.id), '#!/bin/sh\npwd\nprintf "%s\\n" "$@"\n', { mode: 0o755 });
  const run = (id: (typeof TERMINAL_AGENTS)[number]["id"]) =>
    execFileSync("/bin/sh", ["-c", continueCommand(id, root, about, false)], { encoding: "utf8", env: { ...process.env, PATH: `${bin}:/bin:/usr/bin` } }).trimEnd().split("\n");
  assert.deepEqual(run("claude"), [root, continueMessage(about)]);
  assert.deepEqual(run("codex"), [root, continueMessage(about)]);
  assert.deepEqual(run("gemini"), [root, "-i", continueMessage(about)]);
  assert.deepEqual(run("opencode"), [root, "--prompt", continueMessage(about)]);
  assert.deepEqual(fs.readdirSync(root), []);
});

test("the chosen language is asked for, and only a known one", () => {
  assert.match(continueMessage({ ...about, language: "Indonesian" }), /what I want\. Answer in Indonesian\.$/);
  for (const language of ["", null, "x'; rm"]) assert.match(continueMessage({ ...about, language }), /what I want\.$/);
  assert.equal(importMessage("~/old", "Indonesian"), "Import my finished work into MotionMind. Answer in Indonesian.\n\n~/old");
  assert.equal(importMessage(""), "Import my finished work into MotionMind.");
});

test("PowerShell gets its own separator and quotes", () => {
  assert.match(continueCommand("claude", "C:\\it's", about, true), /^cd 'C:\\it''s'; claude 'Use the motionmind skill\./);
});

test("the text for a chat holds what is known and nothing empty", () => {
  const text = chatText({ ...about, title: "Promo", about: [["Hook", "Hi"], ["CTA", null], ["Notes", ""]], breakdown: "x".repeat(7000), notes: "- 0:03 slower" });
  assert.match(text, /“Promo” \(demo\/promo, v2-cut\)[\s\S]*- Hook: Hi\n\n[\s\S]*\(shortened\)[\s\S]*- 0:03 slower/);
  assert.doesNotMatch(text, /CTA|Notes:|null|undefined/);
  assert.doesNotMatch(chatText({ campaign: "demo/x", about: [] }), /Breakdown|Review notes/);
});
