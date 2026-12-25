// What the chat panel reads out of an answer: the replies offered and the versions linked to.
import assert from "node:assert/strict";
import { test } from "node:test";
import { lastAnswers, linkedVersions, pendingReplies, splitAnswer } from "../lib/answers.ts";

test("the last line of an answer becomes replies and is not shown", () => {
  assert.deepEqual(splitAnswer("Storyboard siap.\n\n[[Oke, buat | Ganti adegan 2]]\n"), { text: "Storyboard siap.", replies: ["Oke, buat", "Ganti adegan 2"] });
  assert.deepEqual(splitAnswer("Ready?\n`[[Yes|Yes||No]]`"), { text: "Ready?", replies: ["Yes", "No"] });
  assert.deepEqual(splitAnswer(`Pick.\n[[1|2|3|4|5|${"x".repeat(81)}]]`).replies, ["1", "2", "3", "4"]);
  assert.deepEqual(splitAnswer(`Pick.\n[[${"x".repeat(81)}]]`), { text: "Pick.", replies: [] });
});

test("while it is being written the line stays hidden; other brackets are left alone", () => {
  for (const half of ["\n[", "\n[[", "\n[[Oke, bu", "\n[[Oke|Lain]"]) assert.deepEqual(splitAnswer(`Siap.${half}`), { text: "Siap.", replies: [] }, half);
  for (const text of ["See [[a|b]] in the middle.", "[[a|b]]\nand more", "Link: [v1](/r/a/b/v1)", "- [x] done", "Ends [[inline|here]]"]) assert.deepEqual(splitAnswer(text), { text, replies: [] }, text);
});

test("only the newest message can wait for a reply", () => {
  const ask = { id: 1, kind: "agent", text: "Ok?\n[[Yes|No]]" };
  assert.deepEqual(pendingReplies([ask]), ["Yes", "No"]);
  assert.deepEqual(pendingReplies([ask, { id: 2, kind: "user", text: "Yes" }]), []);
  assert.deepEqual(pendingReplies([ask, { id: 2, kind: "note", text: "Stopped." }]), []);
  assert.deepEqual(pendingReplies([]), []);
});

test("versions come from the Studio's own links, once each, and not from a long list", () => {
  assert.deepEqual(linkedVersions("[v2](/r/demo/x/v2-cut) and again [here](/r/demo/x/v2-cut), before it [v1](/r/demo/x/v1)"), ["demo/x/v2-cut", "demo/x/v1"]);
  for (const text of ["[a](https://evil.example/r/a/b/v1)", "[a](/r/a/b/../v1)", "[a](/c/a/b)", "/r/a/b/v1"]) assert.deepEqual(linkedVersions(text), [], text);
  assert.deepEqual(linkedVersions([1, 2, 3, 4].map((n) => `[v${n}](/r/a/b/v${n})`).join(" ")), []);
});

test("each finished turn has one last answer; a running turn has none yet", () => {
  const items = ["user", "agent", "tool", "agent", "user", "agent"].map((kind, n) => ({ id: n + 1, kind, text: "" }));
  assert.deepEqual([...lastAnswers(items, false)], [4, 6]);
  assert.deepEqual([...lastAnswers(items, true)], [4]);
});
