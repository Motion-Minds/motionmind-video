import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { glide, pickExample, placeCard, scrollGoal, TOUR_LANGS, tourLang, tourSteps } from "../lib/tour.ts";
import { STUDIO } from "./helpers.ts";

const video = { href: "/r/demo/x/v2-b", dir: "projects/demo/x/runs/v2-b", video: true, logged: true };
const targets = (ctx: Parameters<typeof tourSteps>[0]) => tourSteps(ctx).map((s) => s.target ?? null);

test("an empty workspace gets only the steps that have something to show", () => {
  assert.deepEqual(targets({ example: null, videos: 0, tracked: 0 }), [null, "ask", "new", "starter", "agent", "versions", "tour"]);
});

test("a full workspace gets every step; Compare needs two videos and Stage a logged version", () => {
  assert.deepEqual(targets({ example: video, videos: 2, tracked: 1 }), [null, "ask", "new", "starter", "agent", "versions", "review", "next-step", "stage", "compare", "autolog", "tour"]);
  assert.equal(targets({ example: video, videos: 1, tracked: 0 }).includes("compare"), false);
  assert.equal(targets({ example: { ...video, logged: false }, videos: 2, tracked: 0 }).includes("stage"), false);
});

test("every step is written in every language", () => {
  for (const ctx of [{ example: null, videos: 0, tracked: 0 }, { example: video, videos: 2, tracked: 1 }, { example: { ...video, video: false }, videos: 0, tracked: 0 }]) {
    for (const step of tourSteps(ctx)) {
      for (const lang of TOUR_LANGS) assert.ok(step.text[lang].title && step.text[lang].body, `${step.target} ${lang}`);
      assert.notEqual(step.text.id.body, step.text.en.body);
    }
  }
});

test("the language is the one picked before, else the browser's, else English", () => {
  assert.equal(tourLang("en", "id-ID"), "en");
  assert.equal(tourLang(null, "id-ID"), "id");
  assert.equal(tourLang(null, "id"), "id");
  assert.equal(tourLang("xx", "fr-FR"), "en");
});

test("every target exists as a data-tour attribute in the Studio", () => {
  const source = ["app", "components"]
    .flatMap((dir) => fs.readdirSync(path.join(STUDIO, dir), { recursive: true }).map((f) => path.join(STUDIO, dir, String(f))))
    .filter((f) => f.endsWith(".tsx"))
    .map((f) => fs.readFileSync(f, "utf8"))
    .join("\n");
  for (const t of targets({ example: video, videos: 2, tracked: 1 })) if (t) assert.ok(source.includes(`data-tour="${t}"`), t);
});

test("the example is the newest logged video, then any video, then images", () => {
  const run = (id: string, kind: string, registry: unknown, modified: string) => ({ id, kind, registry, modified });
  const runs = [run("empty", "empty", null, "9"), run("image", "image", {}, "8"), run("unlogged", "video", null, "7"), run("old", "video", {}, "1"), run("new", "video", {}, "2")];
  assert.equal(pickExample(runs)?.id, "new");
  assert.equal(pickExample(runs.slice(0, 3))?.id, "unlogged");
  assert.equal(pickExample(runs.slice(0, 2))?.id, "image");
  assert.equal(pickExample(runs.slice(0, 1)), null);
});

test("the card sits beside its target and never leaves the window", () => {
  const card = { width: 360, height: 200 };
  const view = { width: 1200, height: 800 };
  assert.deepEqual(placeCard(null, card, view), { left: 420, top: 300 });
  assert.deepEqual(placeCard({ left: 20, top: 100, width: 200, height: 40 }, card, view), { left: 236, top: 100 });
  assert.deepEqual(placeCard({ left: 800, top: 780, width: 380, height: 300 }, card, view), { left: 424, top: 588 });
  assert.deepEqual(placeCard({ left: 20, top: 10, width: 1160, height: 300 }, card, view), { left: 20, top: 326 });
  // Fills the window: the card covers its lower right corner.
  assert.deepEqual(placeCard({ left: 0, top: -50, width: 1200, height: 900 }, card, view), { left: 828, top: 588 });
  assert.deepEqual(placeCard({ left: 0, top: 0, width: 375, height: 700 }, card, { width: 375, height: 150 }), { left: 12, top: 12 });
});

test("the highlight glides: a gentle start, no overshoot, there in half a second, at any frame rate", () => {
  for (const fps of [30, 60, 120]) {
    let s = { value: 0, velocity: 0 };
    const path = [0];
    for (let i = 0; i < fps; i++) path.push((s = glide(s, 600, 1 / fps)).value);
    assert.ok(600 - path[fps / 2] < 3, `${fps} fps`);
    assert.deepEqual(s, { value: 600, velocity: 0 }, `${fps} fps`);
    assert.ok(path.every((v, i) => i === 0 || (v >= path[i - 1] && v <= 600)), `${fps} fps`);
    // The first frame is not the fastest one.
    assert.ok(path[1] - path[0] < Math.max(...path.slice(1).map((v, i) => v - path[i])), `${fps} fps`);
  }
});

test("scrolling centres a target, starts at the top of a tall one, and stays within the page", () => {
  assert.equal(scrollGoal(1000, 200, 800, 5000), 700);
  assert.equal(scrollGoal(1000, 700, 800, 5000), 928);
  assert.equal(scrollGoal(100, 200, 800, 5000), 0);
  assert.equal(scrollGoal(1000, 200, 800, 300), 300);
});
