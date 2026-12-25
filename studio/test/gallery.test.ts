import assert from "node:assert/strict";
import { test } from "node:test";
import { applyFilter, arrange, asSort, brandGroups, bucketOf, filterQuery, madeAt, readFilter, sortRuns, type GalleryFilter } from "../lib/gallery.ts";

const none: GalleryFilter = { campaign: null, stage: null, q: null };

const runs = [
  { project: "demo/a", stage: "production", kind: "video", v: "a1" },
  { project: "demo/a", stage: null, kind: "video", v: "a2" },
  { project: "demo/b", stage: "staging", kind: "image", v: "b1" },
  { project: "demo/b", stage: null, kind: "empty", v: "b2" },
];
const versions = (f: Partial<GalleryFilter>) => applyFilter(runs, { ...none, ...f }).map((r) => r.v);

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
  assert.deepEqual(applyFilter(runs, none, true).map((r) => r.v), ["a1", "a2", "b1"]);
  assert.deepEqual(applyFilter(runs, { ...none, stage: "empty" }, true).map((r) => r.v), ["b2"]);
});

test("the URL is the source of truth; unknown stages are ignored", () => {
  assert.deepEqual(readFilter(new URLSearchParams("campaign=demo%2Fa&stage=staging&q=cold+brew")), { campaign: "demo/a", stage: "staging", q: "cold brew" });
  assert.deepEqual(readFilter(new URLSearchParams("stage=bogus&campaign=&q=")), none);
});

test("changing one filter keeps the other and unrelated parameters", () => {
  const cur = new URLSearchParams("campaign=demo%2Fa&a=1");
  assert.equal(filterQuery(cur, { stage: "production" }), "?campaign=demo%2Fa&a=1&stage=production");
  assert.equal(filterQuery(cur, { campaign: null }), "?a=1");
  assert.equal(filterQuery(new URLSearchParams("stage=staging"), { stage: null }), "");
});

test("a brand alone covers all of its campaigns, and only its own", () => {
  assert.deepEqual(versions({ campaign: "demo" }), ["a1", "a2", "b1", "b2"]);
  assert.deepEqual(versions({ campaign: "dem" }), []);
});

test("search needs every word, in the campaign, version or title", () => {
  const list = [
    { project: "cafe/cold-brew", stage: null, kind: "video", version: "v1-first-cut", title: "Opening" },
    { project: "cafe/menu", stage: null, kind: "video", version: "v2-cold", title: "Summer menu" },
  ];
  const find = (q: string) => applyFilter(list, { ...none, q }).map((r) => r.version);
  assert.deepEqual(find("COLD"), ["v1-first-cut", "v2-cold"]);
  assert.deepEqual(find("cold  opening"), ["v1-first-cut"]);
  assert.deepEqual(find("summer brew"), []);
});

test("campaigns are grouped by brand with their number of versions", () => {
  assert.deepEqual(brandGroups([{ project: "b/x" }, { project: "a/z" }, { project: "a/y" }, { project: "a/z" }]), [
    { brand: "a", count: 3, campaigns: [{ project: "a/y", name: "y", count: 1 }, { project: "a/z", name: "z", count: 2 }] },
    { brand: "b", count: 1, campaigns: [{ project: "b/x", name: "x", count: 1 }] },
  ]);
});

test("versions sort by when they were made, last changed or name; by stage keeps the order they came in", () => {
  const run = (title: string, created: number, changed: number) => ({ title, created: { ms: created }, changed: { ms: changed } });
  const list = [run("Promo v10", 2, 9), run("promo v2", 3, 3), run("Ad", 1, 5), run("Zoo", 3, 4)];
  const order = (sort: Parameters<typeof sortRuns>[1]) => sortRuns(list, sort).map((r) => r.title);
  assert.deepEqual(order("stage"), ["Promo v10", "promo v2", "Ad", "Zoo"]);
  assert.deepEqual(order("newest"), ["promo v2", "Zoo", "Promo v10", "Ad"]);
  assert.deepEqual(order("oldest"), ["Ad", "Promo v10", "promo v2", "Zoo"]);
  assert.deepEqual(order("changed"), ["Promo v10", "Ad", "Zoo", "promo v2"]);
  assert.deepEqual(order("name"), ["Ad", "promo v2", "Promo v10", "Zoo"]);
  assert.equal(list[0].title, "Promo v10"); // the list itself is left alone
});

test("a version was made at the earliest date known, not when it was logged or copied", () => {
  const at = (day: number) => new Date(2026, 10, day, 9, 0).getTime();
  assert.equal(madeAt("2026-11-13 09:00", at(4), at(5)), at(4)); // logged later
  assert.equal(madeAt("2026-11-01 09:00", at(4), at(4)), at(1)); // folder copied later
  assert.equal(madeAt(null, 0, at(5)), at(5)); // the disk keeps no creation date
  assert.equal(madeAt(null, 0), 0);
});

test("the order travels in the URL with the filters; an unknown one is ignored", () => {
  assert.equal(filterQuery(new URLSearchParams("stage=staging"), { sort: "newest" }), "?stage=staging&sort=newest");
  assert.equal(filterQuery(new URLSearchParams("stage=staging&sort=newest"), { stage: null }), "?sort=newest");
  assert.deepEqual([asSort("changed"), asSort("bogus"), asSort(null)], ["changed", null, null]);
});

test("pinned versions come first in every order, archived ones last on the overview pages", () => {
  const run = (title: string, ms: number, pinned: boolean, stage: string) => ({ title, created: { ms }, changed: { ms }, pinned, stage });
  const list = [run("a", 1, false, "archived"), run("b", 2, true, "archived"), run("c", 3, false, "staging"), run("d", 4, true, "staging")];
  const order = (sort: Parameters<typeof arrange>[1], last: boolean) => arrange(list, sort, last).map((r) => r.title).join("");
  assert.equal(order("newest", true), "dbca");
  assert.equal(order("oldest", true), "bdca");
  assert.equal(order("stage", false), "bdac");
});
