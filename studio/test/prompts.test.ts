import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import type { Review } from "../core/review.ts";
import { findProjects, shortName, shortVersion, type Project } from "../lib/projects.ts";
import { askMessage, chatStarters, fillTemplate, formatFor, projectMessage, reviewNotes, starterHref } from "../lib/prompts.ts";
import { STUDIO } from "./helpers.ts";

const comment = (id: number, text: string, at_s: number | null, resolved = false) => ({ id, text, at_s, by: "ana", created_at: "2026-11-27 10:00", resolved_at: resolved ? "2026-11-27 11:00" : null });

test("empty fields drop their line; a multi-line value starts on its own line", () => {
  const out = fillTemplate("Revise {{run}}.\nNotes: {{notes}}\nRefs: {{refs}}\n\n\nEnd", { run: "v2-cut", notes: "- a\n- b", refs: "  " });
  assert.equal(out, "Revise v2-cut.\nNotes:\n- a\n- b\n\nEnd");
});

test("review notes: open comments in video order, whole-video last, resolved left out, verdict note first", () => {
  const review = {
    comments: [comment(1, "logo\ntoo small", null), comment(2, "text too fast", 8.04), comment(3, "fixed already", 2, true), comment(4, "cut earlier", 3.5)],
    verdict: { status: "changes_requested", note: "Calmer music", by: "ana", at: "2026-11-27 12:00" },
  } as unknown as Review;
  assert.equal(
    reviewNotes(review),
    ["- Overall (ana): Calmer music", "- 0:03.5: cut earlier (#4, ana)", "- 0:08.0: text too fast (#2, ana)", "- whole video: logo too small (#1, ana)"].join("\n"),
  );
  assert.equal(reviewNotes({ comments: [comment(1, "x", 1, true)], verdict: null } as unknown as Review), "");
});

test("format follows the version's aspect ratio; unknown aspects fall back to the kit default", () => {
  assert.equal(formatFor("9:16"), "9:16 (1080×1920, Reels/TikTok)");
  assert.equal(formatFor("4:5"), "4:5 (1080×1350, feed)");
  assert.equal(formatFor("21:9"), undefined);
  assert.equal(formatFor(null), undefined);
});

test("starter kit links carry only filled values", () => {
  assert.equal(starterHref("revision", { brand: "demo", run: "v1-x", notes: "- a\n- b", refs: "" }), "/starter?kit=revision&brand=demo&run=v1-x&notes=-+a%0A-+b");
});

test("the shipped kits use the fields these prompts fill", () => {
  const kit = (id: string) => fs.readFileSync(path.join(STUDIO, "starter-kits", `${id}.md`), "utf8");
  for (const f of ["brand", "campaign", "run", "notes"]) assert.ok(kit("revision").includes(`{{${f}}}`), `revision.md uses {{${f}}}`);
  for (const f of ["brand", "campaign", "version", "change", "format", "extra"]) assert.ok(kit("new-version").includes(`{{${f}}}`), `new-version.md uses {{${f}}}`);
});

test("the agent box sends the person's own words, plus only what they cannot know has to be said", () => {
  assert.equal(askMessage({ kind: "new" }, "  A promo for my cafe  "), "A promo for my cafe");
  assert.equal(askMessage({ kind: "new" }, "A promo", "1:1 (1080×1080)"), "A promo\n\nFormat: 1:1 (1080×1080)");
  const next = { kind: "next", campaign: "demo/x", next: 4, from: "v3-calm" } as const;
  assert.match(askMessage(next, "Warmer ending"), /^Make v4 of demo\/x, starting from v3-calm\. Leave v3-calm as it is[\s\S]*What changes: Warmer ending$/);
  assert.match(askMessage(next, "- a\n- b"), /What changes:\n- a\n- b$/);
  assert.match(askMessage(next, "- a"), /What changes:\n- a$/);
  assert.match(askMessage(next, ""), /What changes: see the attached files$/);
  assert.equal(askMessage({ ...next, from: null }, "A teaser"), "Make v4 of demo/x.\n\nA teaser");
  assert.match(askMessage({ kind: "build", campaign: "demo/x", version: "v1" }, "A teaser"), /^Build v1 of demo\/x\.[\s\S]*still empty\.\n\nA teaser$/);
});

test("a message about a picked project names it and its latest version", () => {
  assert.equal(projectMessage({ campaign: "demo/x", from: "v3-calm" }, " Make it shorter "), "Make it shorter\n\nExisting project: demo/x (latest version v3-calm)");
  assert.equal(projectMessage({ campaign: "demo/x", from: null }, ""), "Existing project: demo/x (no finished version yet)");
});

test("an empty chat only talks about this version where one is open", () => {
  const about = (path: string) => chatStarters(path).some((s) => s.includes("this version"));
  assert.ok(about("/r/demo/x/v1-a"));
  for (const path of ["/", "/video", "/c/demo/x", "/compare"]) assert.ok(!about(path) && chatStarters(path).length);
});

test("projects are found by any words of their name, latest version or title", () => {
  const project = (campaign: string, from: string | null, title: string | null): Project => ({ campaign, from, title, next: 1, versions: 1, changedMs: 0, mp4Url: null, imageUrl: null });
  const all = [project("cafe/opening", "v2-warm", "Warm ending"), project("demo/duo", null, null)];
  const found = (q: string) => findProjects(all, q).map((p) => p.campaign);
  assert.deepEqual(found("  "), ["cafe/opening", "demo/duo"]);
  assert.deepEqual(found("ENDING cafe"), ["cafe/opening"]);
  assert.deepEqual(found("duo"), ["demo/duo"]);
  assert.deepEqual(found("cafe duo"), []);
});

test("a tile shows the project without its brand and the version without its name", () => {
  assert.equal(shortName({ campaign: "cafe/opening-promo" }), "opening-promo");
  assert.deepEqual(["v12-warm-ending", "v3", "cache"].map(shortVersion), ["v12", "v3", "cache"]);
});
