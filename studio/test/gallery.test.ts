import assert from "node:assert/strict";
import { test } from "node:test";
import { applyFilter, bucketOf, filterQuery, readFilter } from "../lib/gallery.ts";

const runs = [
  { project: "demo/a", stage: "production", kind: "video", v: "a1" },
  { project: "demo/a", stage: null, kind: "video", v: "a2" },
  { project: "demo/b", stage: "staging", kind: "image", v: "b1" },
  { project: "demo/b", stage: null, kind: "empty", v: "b2" },
];
const versions = (f: Parameters<typeof applyFilter>[1]) => applyFilter(runs, f).map((r) => r.v);

test("buckets match the KPI tiles: no output is its own bucket, not 'not logged'", () => {
  assert.deepEqual(runs.map(bucketOf), ["production", "unlogged", "staging", "empty"]);
});

test("filters combine campaign and stage", () => {
  assert.deepEqual(versions({ campaign: null, stage: null }), ["a1", "a2", "b1", "b2"]);
  assert.deepEqual(versions({ campaign: "demo/a", stage: null }), ["a1", "a2"]);
  assert.deepEqual(versions({ campaign: null, stage: "unlogged" }), ["a2"]);
  assert.deepEqual(versions({ campaign: "demo/b", stage: "empty" }), ["b2"]);
});

test("hideEmpty keeps versions without output out of the unfiltered list only", () => {
  assert.deepEqual(applyFilter(runs, { campaign: null, stage: null }, true).map((r) => r.v), ["a1", "a2", "b1"]);
  assert.deepEqual(applyFilter(runs, { campaign: null, stage: "empty" }, true).map((r) => r.v), ["b2"]);
});

test("the URL is the source of truth; unknown stages are ignored", () => {
  assert.deepEqual(readFilter(new URLSearchParams("campaign=demo%2Fa&stage=staging")), { campaign: "demo/a", stage: "staging" });
  assert.deepEqual(readFilter(new URLSearchParams("stage=bogus&campaign=")), { campaign: null, stage: null });
});

test("changing one filter keeps the other and unrelated parameters", () => {
  const cur = new URLSearchParams("campaign=demo%2Fa&a=1");
  assert.equal(filterQuery(cur, { stage: "production" }), "?campaign=demo%2Fa&a=1&stage=production");
  assert.equal(filterQuery(cur, { campaign: null }), "?a=1");
  assert.equal(filterQuery(new URLSearchParams("stage=staging"), { stage: null }), "");
});
