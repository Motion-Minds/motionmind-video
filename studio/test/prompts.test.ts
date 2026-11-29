import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import type { Review } from "../core/review.ts";
import { fillTemplate, formatFor, reviewNotes, starterHref } from "../lib/prompts.ts";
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
