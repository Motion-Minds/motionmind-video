import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { codexReader } from "../core/agent.ts";
import { generationParams } from "../core/generation.ts";
import { creditsOf } from "../core/higgsfield.ts";
import { UserError } from "../core/store.ts";
import { addTurn, claudeUsage, codexUsage, madeSince, outputs, readUsage, sumUsage, type Turn } from "../core/usage.ts";
import { askedProject, projectMessage } from "../lib/prompts.ts";
import { dollars, tokens, usageLine } from "../lib/usage.ts";
import { makeRun, runCli, seedRegistry, tempStore } from "./helpers.ts";

const V1 = "demo/ai/v1-a";
const turn = (over: Partial<Turn> = {}): Turn => ({ agent: "codex", chat: "c1", session: "s1", resumed: false, versions: [], usage: { model: null, input: 100, cached: 40, output: 10, cost_usd: null }, ...over });
const total = (input: number, cached: number, output: number) => ({ model: null, input, cached, output, cost_usd: null });

test("Claude: this message's figures, not the conversation's running total", () => {
  const result = {
    total_cost_usd: 9, usage: { input_tokens: 1, output_tokens: 1 }, modelUsage: { a: { inputTokens: 999, costUSD: 9 } },
    model_usage_since_last_result: { a: { inputTokens: 2, cacheReadInputTokens: 100, cacheCreationInputTokens: 30, outputTokens: 5, costUSD: 0.25 }, b: { inputTokens: 1, outputTokens: 1, costUSD: 0.5 } },
  };
  assert.deepEqual(claudeUsage(result), { model: "a + b", input: 133, cached: 100, output: 6, cost_usd: 0.75 });
  assert.deepEqual(claudeUsage({ total_cost_usd: 9, usage: { input_tokens: 2, cache_read_input_tokens: 10, output_tokens: 3 } }), { model: null, input: 12, cached: 10, output: 3, cost_usd: null });
  assert.equal(claudeUsage({}), null);
});

test("Codex: a continued conversation reports its total, so each message is the difference", (t) => {
  const store = tempStore(t);
  assert.deepEqual(codexReader("/w")({ type: "turn.completed", usage: { input_tokens: 100, cached_input_tokens: 40, output_tokens: 10 } }), [{ type: "end", error: null, usage: total(100, 40, 10) }]);
  assert.equal(codexUsage({}), null);
  addTurn(store, turn());
  assert.deepEqual(addTurn(store, turn({ resumed: true, usage: total(250, 140, 15) })), total(150, 100, 5));
  assert.deepEqual(addTurn(store, turn({ resumed: true, usage: total(30, 0, 5) })), total(30, 0, 5), "the count started again");
  // Begun before usage was written down: this one cannot be told, the next one can.
  assert.equal(addTurn(store, turn({ session: "old", resumed: true, usage: total(5000, 0, 50) })), null);
  assert.deepEqual(addTurn(store, turn({ session: "old", resumed: true, usage: total(5100, 0, 60) })), total(100, 0, 10));
  assert.deepEqual(sumUsage(readUsage(store)), { messages: 4, input: 380, cached: 140, output: 30, cost_usd: null });
});

test("messages before the first version count for it; unreadable or foreign lines are skipped", (t) => {
  const store = tempStore(t);
  addTurn(store, turn());
  addTurn(store, turn({ chat: "other" }));
  addTurn(store, turn({ session: "s2", versions: [V1] }));
  addTurn(store, turn({ session: "s3" }));
  fs.appendFileSync(store.path(".usage.jsonl"), `{broken\n${JSON.stringify({ at: "2026-01-01T00:00:00Z", agent: "claude", input: -5, output: 7, cost_usd: "9", versions: ["../../x", V1, 3] })}\n{"agent":"evil","at":"2026-01-01"}\n`);
  const read = readUsage(store);
  assert.deepEqual(read.map((e) => e.versions), [[V1], [], [V1], [], [V1]]);
  assert.deepEqual([read[4].input, read[4].output, read[4].cost_usd], [0, 7, null]);
});

test("a message counts for its project, also when it made nothing", (t) => {
  const store = tempStore(t);
  const say = (chat: string, versions: string[], project: string | null) => addTurn(store, turn({ chat, session: `${Math.random()}`, versions, project }));
  say("a", [], "demo/other");
  say("a", [], null);
  say("a", [V1], "demo/other");
  say("a", [], null);
  say("b", [], "demo/ai");
  say("c", [], null);
  assert.deepEqual(readUsage(store).map((e) => e.projects), [["demo/other"], ["demo/ai"], ["demo/ai"], ["demo/ai"], ["demo/ai"], []]);
  assert.deepEqual(readUsage(store)[0].versions, []);
  assert.equal(askedProject(projectMessage({ campaign: "demo/ai", from: "v1-a" }, "Shorter")), "demo/ai");
  assert.equal(askedProject(projectMessage({ campaign: "demo/ai", from: null }, "")), "demo/ai");
  assert.equal(askedProject("Existing project: demo/ai"), null);
});

test("what a message made: a new version, or new output in one; a new stage is not", (t) => {
  const store = tempStore(t);
  const run = (version: string, hash: string, stage: "staging" | "archived" = "staging") => makeRun({ run_id: version, project: "demo/ai", version, stage, hashes: { mp4_sha256: hash } });
  seedRegistry(store, [run("v1-a", "x"), run("v2-b", "y")]);
  const before = outputs(store);
  assert.deepEqual(madeSince(store, before), []);
  seedRegistry(store, [run("v1-a", "x", "archived"), run("v2-b", "z")]);
  fs.mkdirSync(store.path("projects", "demo", "ai", "runs", "v3-c"), { recursive: true });
  assert.deepEqual(madeSince(store, before).sort(), ["demo/ai/v2-b", "demo/ai/v3-c"]);
});

test("a Higgsfield payment belongs to the generation of the same model made just before it, once", () => {
  const at = (s: string) => `2026-01-01T00:00:${s}Z`;
  const jobs = [{ id: "b", model: "Nano", created_at: at("01.200") }, { id: "a", model: "Nano", created_at: at("01.000") }, { id: "c", model: "Seedance", created_at: at("01.000") }, { id: "d", model: "Nano", created_at: at("30.000") }];
  const paid = [["01.300", "Nano", 2], ["01.100", "Nano", 1], ["09.000", "Seedance", 35]].map(([s, name, credits]) => ({ at: Date.parse(at(s as string)), name: name as string, credits: credits as number }));
  assert.deepEqual([...creditsOf(jobs, paid)].sort(), [["a", 1], ["b", 2]]);
});

test("credits and tokens are numbers, apart from the dollar cost", () => {
  assert.deepEqual(generationParams({ credits: "0.75", tokens: 1200 }), { credits: 0.75, tokens: 1200 });
  assert.throws(() => generationParams({ credits: "many" }), UserError);
  assert.throws(() => generationParams({ tokens: -1 }), UserError);
});

test("numbers in words", () => {
  assert.deepEqual([0, 950, 12_345, 123_456, 999_700, 4_200_000].map(tokens), ["0", "950", "12.3k", "123k", "1M", "4.2M"]);
  assert.deepEqual([0, 0.004, 1.5].map(dollars), ["$0.00", "<$0.01", "$1.50"]);
  assert.equal(usageLine({ input: 900, cached: 0, output: 50, cost_usd: null }), "950 tokens");
  assert.equal(usageLine({ input: 12_000, cached: 9000, output: 345, cost_usd: 0.12 }), "12.3k tokens · 9k from cache · ≈ $0.12 at API prices");
});

test("motionmind usage", (t) => {
  const store = tempStore(t);
  addTurn(store, turn({ agent: "claude", versions: [V1], usage: { model: "m", input: 1000, cached: 0, output: 5, cost_usd: 0.5 } }));
  const res = runCli(["usage", "--json", "--campaign", "demo/ai"], { MOTIONMIND_STORE: store.root });
  assert.equal(res.code, 0, res.stderr);
  assert.deepEqual(JSON.parse(res.stdout).agents.claude, { messages: 1, input: 1000, cached: 0, output: 5, cost_usd: 0.5 });
  assert.match(runCli(["usage"], { MOTIONMIND_STORE: store.root }).stdout, /claude +1 messages · 1,000 tokens in/);
});
