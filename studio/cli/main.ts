// `motionmind` — tracking + studio for code-made videos (HyperFrames and any .mp4), in the spirit of MLflow.
import { spawn } from "node:child_process";
import fs from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs, type ParseArgsConfig } from "node:util";
import { generationParams } from "../core/generation.ts";
import * as higgsfield from "../core/higgsfield.ts";
import { fieldsOf } from "../core/higgsfield-form.ts";
import { isLoopback } from "../core/host.ts";
import { archive, describeInspection, inspect } from "../core/archive.ts";
import * as runs from "../core/runs.ts";
import * as review from "../core/review.ts";
import { musicBed } from "../core/music.ts";
import { doctor } from "../core/checks.ts";
import * as sfx from "../core/sfx.ts";
import { installSkill, packageVersion, setupWorkspace } from "../core/setup.ts";
import { readClips, readUsage, sumUsage } from "../core/usage.ts";
import { checkSfx } from "../core/sfx-check.ts";
import { beatAutolog, clearAutolog, expandHome, isDir, isFile, parseCampaign, STAGES, Store, UserError, type Stage } from "../core/store.ts";

const PACKAGE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
process.env.MOTIONMIND_PACKAGE_DIR ??= PACKAGE_DIR;

const HELP = `motionmind — tracking & studio for videos made from code (HyperFrames, any .mp4)

Store: ${"$"}MOTIONMIND_STORE, the nearest folder containing motionmind.store.json, or ~/.motionmind

Get started:
  motionmind setup [folder] [--no-hyperframes-skill] [--force]           create a workspace + install the motionmind agent skill
  motionmind doctor                                                       check Node, ffmpeg, HyperFrames/Chrome, skill, AI agents
  motionmind skill install [--global] [--force]                          install/update the motionmind skill (workspace or ~)

Track & view:
  motionmind ui [--port 4310] [--host 127.0.0.1] [--no-watch] [--dev]   Studio + autolog of tracked projects
  motionmind track <folder> --campaign <brand>/<campaign> [--backfill]    track a HyperFrames project / export folder
  motionmind untrack <brand>/<campaign>
  motionmind tracked                                                      list tracked projects
  motionmind watch [--once] [--interval 2]                                autolog without the Studio
  motionmind log <video> --campaign <brand>/<campaign> [--version v<N>-<slug>] [--src <folder>] [--title …]
           [--stage staging|production|archived] [--force] [--param k=v]… [--metric k=n]… [--notes …] [--run-id …]
           [--sheet …] [--breakdown …] [--design …]                       stage defaults to staging
  motionmind log <image|folder> --campaign <brand>/<campaign> [--version …] [--title …] [--stage …] [--param k=v]… [--notes …]
                                                                          image deliverable (carousel, cover): a run folder of
                                                                          the campaign is logged in place, other folders are copied
           [--model <name>] [--prompt "…" | --prompt-file <txt>] [--seed <n>] [--cost <usd>] [--credits <n>] [--tokens <n>]
                                                                          how an AI-generated video or image was made; also read
                                                                          from <file>.gen.json {"model","prompt","seed","cost_usd","credits","tokens"}
                                                                          next to the file, by autolog too (flags win)
  motionmind init <brand>/<campaign> <version> [--resolution portrait|landscape|square]   new version: HyperFrames project in the store
  motionmind import <folder> <brand>/<campaign> <version>
  motionmind inspect <file|folder>… [--json]                              what finished videos and images are there, with date, size and
                                                                          what is already in the store; changes nothing
  motionmind archive <file|folder>… --campaign <brand>/<campaign> [--together] [--title …]
                                                                          copy finished work in as archived versions, oldest first; a
                                                                          folder means every video in it, --together makes its images one
                                                                          version. Originals stay; what is already here is skipped
  motionmind edit <brand>/<campaign> [version] [--stop]                  HyperFrames Studio; no version = the tracked project
  motionmind render <brand>/<campaign> [version] [--crf 18] [--force]     no version = render the tracked project, then log it; production/archived need --force
  motionmind promote <run_id> --stage production|staging|archived [--force] [--campaign <brand>/<campaign>]
  motionmind review <brand>/<campaign> <version>                        print the version's review: verdict + comments (open first)
           [--comment "…" [--at <seconds>]] [--resolve <id>] [--reopen <id>]
           [--approve | --request-changes] [--note "…"] [--by <name>]  --by defaults to "agent"; reviewers use the Studio run page
  motionmind list [--campaign <brand>/<campaign>] [--json]              --json prints the registry entries
  motionmind compare <run_a> <run_b> [--campaign <brand>/<campaign>] [--json]   a version also works when only one campaign has it
  motionmind music --out <wav> --duration <s> [--bpm 120] [--seed 817]    original music bed (48 kHz stereo WAV, no samples)
           [--sections "0:groove,…"] [--bells "3.0,9.5"] [--duck 9.5:0.2]  sections: <bar>:<kind>, bar counted from 0 (not seconds);
                                                                          kind: tense|calm|groove|lift|outro
  motionmind sfx scan                                                     refresh the SFX library's catalog.json (manual fields kept)
  motionmind sfx list [--category X] [--query Y] [--unlicensed]           library: ${"$"}MOTIONMIND_SFX, sfx_library, ~/.motionmind/sfx, bundled pack
  motionmind sfx check <brand>/<campaign> <version>                       compare plan/sfx.md with the version's audio clips: missing,
                                                                          late, too loud or too quiet, with the value to set
  motionmind higgsfield                                                   Higgsfield (AI video and images): connected? credits left
  motionmind higgsfield models | model <id> | recent                      its models, a model's settings, your latest generations
  motionmind higgsfield save <job_id> --campaign <brand>/<campaign> [--version v<N>-<slug>]
                                                                          download a finished generation as a new version (free);
                                                                          generating spends credits: only in the Studio (/higgsfield)
  motionmind usage [--campaign <brand>/<campaign>] [--json]               tokens of the Studio chat's agents, credits and cost of AI clips
  motionmind migrate                                                      convert an old hub (dashboard/registry.json) to store 3.0
  motionmind store                                                        print the store location
  motionmind --version                                                    print the motionmind version

QA: production (log --stage production, promote --stage production) requires −14 ±0.5 LUFS and true peak ≤ −1 dBFS
when the video has audio; --force overrides and the override is written to LOG.md.`;

type Options = NonNullable<ParseArgsConfig["options"]>;

function args<const T extends Options>(argv: string[], options: T) {
  return parseArgs({ args: argv, options, allowPositionals: true, strict: true } as const);
}

const printJson = (value: unknown) => console.log(JSON.stringify(value, null, 2));
const print = (r: runs.Result) => console.log(r.lines.join("\n"));

function keyValues(list: string[] | undefined, numeric: boolean): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const item of list ?? []) {
    const i = item.indexOf("=");
    if (i < 1) throw new UserError(`Expected key=value: '${item}'`);
    const value = item.slice(i + 1);
    if (numeric && !Number.isFinite(Number(value))) throw new UserError(`Metric must be a number: '${item}'`);
    out[item.slice(0, i)] = numeric ? Number(value) : value;
  }
  return out;
}

/** Generation flags of `log`; the prompt comes from the flag or a text file. */
function generationFlags(v: { model?: string; prompt?: string; "prompt-file"?: string; seed?: string; cost?: string; credits?: string; tokens?: string }) {
  let prompt = v.prompt;
  if (v["prompt-file"] !== undefined) {
    if (prompt !== undefined) throw new UserError("Use either --prompt or --prompt-file.");
    const file = path.resolve(expandHome(v["prompt-file"]));
    if (!isFile(file)) throw new UserError(`Prompt file not found: ${file}`);
    prompt = fs.readFileSync(file, "utf8");
  }
  return generationParams({ model: v.model, prompt, seed: v.seed, cost_usd: v.cost, credits: v.credits, tokens: v.tokens });
}

function stageOf(value: string | undefined): Stage | undefined {
  if (value === undefined) return undefined;
  if (!(STAGES as readonly string[]).includes(value)) throw new UserError(`Unknown stage: ${value}`);
  return value as Stage;
}

function need<T>(value: T | undefined, what: string): T {
  if (value === undefined || value === "") throw new UserError(`${what} is required.\n\n${HELP}`);
  return value;
}

async function watchLoop(store: Store, intervalS: number, once: boolean) {
  const skip = new Set<string>();
  const startedAt = new Date().toISOString();
  // The heartbeat tells the Studio that autolog is on; a one-off scan is not "running".
  if (!once) {
    beatAutolog(store, startedAt, intervalS);
    process.on("exit", () => clearAutolog(store));
  }
  for (;;) {
    for (const r of await runs.scanTracked(store, skip)) console.log(`[autolog] ${r.lines.join(" · ")}`);
    if (once) return;
    beatAutolog(store, startedAt, intervalS);
    await sleep(intervalS * 1000);
  }
}

async function ui(store: Store, argv: string[]) {
  const { values } = args(argv, { port: { type: "string", default: "4310" }, host: { type: "string", default: "127.0.0.1" }, "no-watch": { type: "boolean" }, dev: { type: "boolean" } });
  store.ensure();
  const next = createRequire(import.meta.url).resolve("next/dist/bin/next");
  const mode = values.dev ? "dev" : "start";
  if (!values.dev && !isDir(path.join(PACKAGE_DIR, ".next"))) throw new UserError(`The Studio is not built. Run \`npm run build\` in ${PACKAGE_DIR} or use --dev.`);
  const host = String(values.host);
  // The Studio refuses any Host header but loopback; a custom --host is added to that allowlist.
  const allowed = [...(process.env.MOTIONMIND_ALLOWED_HOSTS ?? "").split(","), ...(isLoopback(host) ? [] : [host])].filter(Boolean).join(",");
  if (!isLoopback(host)) {
    console.warn(`Warning: --host ${host} exposes the Studio, which has no login: anyone who can reach it can read your workspace and start renders. Use 127.0.0.1 unless you trust that network.`);
  }
  const child = spawn(process.execPath, [next, mode, "-H", host, "-p", String(values.port)], {
    cwd: PACKAGE_DIR,
    env: { ...process.env, MOTIONMIND_STORE: store.root, MOTIONMIND_PACKAGE_DIR: PACKAGE_DIR, MOTIONMIND_ALLOWED_HOSTS: allowed },
    stdio: ["ignore", "inherit", "inherit"],
  });
  const stop = () => child.kill("SIGTERM");
  process.on("SIGINT", stop).on("SIGTERM", stop);
  child.on("exit", (code) => process.exit(code ?? 0));
  console.log(`MotionMind Studio → http://${values.host}:${values.port} · store ${store.root}`);
  const tracked = store.readConfig().tracked;
  if (!values["no-watch"]) {
    console.log(`Autolog on for ${tracked.length} tracked projects.`);
    await watchLoop(store, 2, false);
  }
}

async function main(argv: string[]) {
  const [cmd, ...rest] = argv;
  const store = new Store();
  switch (cmd) {
    case undefined:
    case "help":
    case "--help":
    case "-h":
      console.log(HELP);
      return;
    case "--version":
    case "-v":
      console.log(packageVersion());
      return;
    case "store":
      console.log(store.root);
      return;
    case "ui":
      return ui(store, rest);
    case "watch": {
      const { values } = args(rest, { once: { type: "boolean" }, interval: { type: "string", default: "2" } });
      if (!values.once) {
        console.log(`Autolog ${store.readConfig().tracked.length} projects · store ${store.root} · Ctrl+C to stop`);
        // Exit normally on Ctrl+C so the "exit" handler removes the heartbeat and the Studio shows autolog as off.
        for (const sig of ["SIGINT", "SIGTERM"] as const) process.once(sig, () => process.exit(0));
      }
      return watchLoop(store, Number(values.interval), Boolean(values.once));
    }
    case "track": {
      const { values, positionals } = args(rest, { campaign: { type: "string" }, backfill: { type: "boolean" } });
      return print(runs.track(store, { dir: need(positionals[0], "Project folder"), campaign: need(values.campaign, "--campaign"), backfill: values.backfill }));
    }
    case "untrack":
      return print(runs.untrack(store, parseCampaign(need(rest[0], "Campaign")).campaign));
    case "tracked": {
      const tracked = store.readConfig().tracked;
      if (!tracked.length) return console.log("No tracked projects yet. `motionmind track <folder> --campaign <brand>/<campaign>`");
      for (const t of tracked) console.log(`${t.campaign.padEnd(32)} ${t.engine.padEnd(12)} ${t.dir}`);
      return;
    }
    case "log": {
      const { values, positionals } = args(rest, {
        campaign: { type: "string" }, version: { type: "string" }, src: { type: "string" }, title: { type: "string" }, stage: { type: "string" },
        "run-id": { type: "string" }, param: { type: "string", multiple: true }, metric: { type: "string", multiple: true }, notes: { type: "string" },
        sheet: { type: "string" }, breakdown: { type: "string" }, design: { type: "string" }, force: { type: "boolean" },
        model: { type: "string" }, prompt: { type: "string" }, "prompt-file": { type: "string" }, seed: { type: "string" }, cost: { type: "string" }, credits: { type: "string" }, tokens: { type: "string" },
      });
      const params = { ...keyValues(values.param, false), ...generationFlags(values) };
      const target = need(positionals[0], "Video, image or image folder");
      const abs = path.resolve(store.root, expandHome(target));
      if (isDir(abs) || runs.isImageDeliverable(path.basename(abs))) {
        const unused = (["src", "sheet", "design", "breakdown", "metric", "force"] as const).filter((k) => values[k] !== undefined);
        if (unused.length) throw new UserError(`${unused.map((k) => `--${k}`).join(", ")} only apply to videos.`);
        return print(await runs.logImages(store, {
          campaign: need(values.campaign, "--campaign"), source: target, version: values.version, title: values.title, stage: stageOf(values.stage),
          runId: values["run-id"], params, notes: values.notes,
        }));
      }
      return print(await runs.logVideo(store, {
        campaign: need(values.campaign, "--campaign"), video: target, version: values.version, src: values.src,
        title: values.title, stage: stageOf(values.stage), runId: values["run-id"], params,
        metrics: keyValues(values.metric, true) as Record<string, number>, notes: values.notes, sheet: values.sheet, breakdown: values.breakdown, design: values.design,
        force: values.force,
      }));
    }
    case "init": {
      const { values, positionals } = args(rest, { engine: { type: "string", default: "hyperframes" }, resolution: { type: "string" } });
      if (values.engine !== "hyperframes") throw new UserError(`Unknown engine: ${values.engine} (hyperframes)`);
      return print(await runs.initRun(store, { campaign: need(positionals[0], "Campaign"), version: need(positionals[1], "Version"), resolution: values.resolution }));
    }
    case "import": {
      const { positionals } = args(rest, {});
      return print(await runs.importRun(store, { source: need(positionals[0], "Source folder"), campaign: need(positionals[1], "Campaign"), version: need(positionals[2], "Version") }));
    }
    case "inspect": {
      const { values, positionals } = args(rest, { json: { type: "boolean" } });
      need(positionals[0], "File or folder");
      const found = await inspect(store, positionals.map((p) => path.resolve(expandHome(p))));
      return values.json ? printJson(found) : console.log(describeInspection(found).join("\n"));
    }
    case "archive": {
      const { values, positionals } = args(rest, { campaign: { type: "string" }, together: { type: "boolean" }, title: { type: "string" } });
      need(positionals[0], "File or folder");
      const done = await archive(store, {
        campaign: need(values.campaign, "--campaign"), files: positionals.map((p) => path.resolve(expandHome(p))), together: values.together, title: values.title,
        // An agent's command is cut off after a while; stopping in time leaves nothing half done.
        maxMs: process.stdout.isTTY ? undefined : 60_000,
        onLine: (line) => console.log(line),
      });
      return console.log(done.lines.at(-1));
    }
    case "edit": {
      const { values, positionals } = args(rest, { stop: { type: "boolean" } });
      return print(await runs.editRun(store, { campaign: need(positionals[0], "Campaign"), version: positionals[1], stop: values.stop }));
    }
    case "render": {
      const { values, positionals } = args(rest, { crf: { type: "string", default: "18" }, force: { type: "boolean" } });
      return print(await runs.renderRun(store, { campaign: need(positionals[0], "Campaign"), version: positionals[1], crf: Number(values.crf), force: values.force }));
    }
    case "promote": {
      const { values, positionals } = args(rest, { stage: { type: "string" }, force: { type: "boolean" }, campaign: { type: "string" } });
      const campaign = values.campaign === undefined ? undefined : parseCampaign(values.campaign).campaign;
      return print(runs.promote(store, need(positionals[0], "run_id"), need(stageOf(values.stage), "--stage"), values.force, campaign));
    }
    case "list": {
      const { values } = args(rest, { campaign: { type: "string" }, json: { type: "boolean" } });
      const list = store.readRegistry().runs.filter((r) => !values.campaign || r.project === values.campaign);
      if (values.json) return printJson(list);
      console.log(`${"RUN_ID".padEnd(34)} ${"VERSION".padEnd(26)} ${"STAGE".padEnd(11)} ${"RES".padEnd(10)} ${"LUFS".padEnd(7)} SOURCE`);
      for (const r of list) {
        const res = r.metrics.width ? `${r.metrics.width}x${r.metrics.height}` : "—";
        console.log(`${r.run_id.padEnd(34)} ${r.version.padEnd(26)} ${r.stage.padEnd(11)} ${res.padEnd(10)} ${String(r.metrics.integrated_lufs ?? "—").padEnd(7)} ${r.source?.kind ?? "hub"}`);
      }
      return;
    }
    case "review": {
      const { values, positionals } = args(rest, {
        comment: { type: "string" }, at: { type: "string" }, resolve: { type: "string" }, reopen: { type: "string" },
        approve: { type: "boolean" }, "request-changes": { type: "boolean" }, note: { type: "string" }, by: { type: "string" },
      });
      const t = { campaign: parseCampaign(need(positionals[0], "Campaign")).campaign, version: need(positionals[1], "Version") };
      const by = values.by ?? "agent";
      const id = (v: string) => (/^\d+$/.test(v) ? Number(v) : (() => { throw new UserError(`Comment id must be a number, got '${v}'.`); })());
      if (values.approve && values["request-changes"]) throw new UserError("Use either --approve or --request-changes.");
      if (values.at !== undefined && values.comment === undefined) throw new UserError("--at belongs to --comment.");
      if (values.comment !== undefined) review.addComment(store, { ...t, text: values.comment, atS: values.at === undefined ? null : Number(values.at), by });
      if (values.resolve !== undefined) review.resolveComment(store, { ...t, id: id(values.resolve) });
      if (values.reopen !== undefined) review.resolveComment(store, { ...t, id: id(values.reopen), reopen: true });
      if (values.approve || values["request-changes"]) {
        review.setVerdict(store, { ...t, status: values.approve ? "approved" : "changes_requested", note: values.note, by });
      } else if (values.note !== undefined) throw new UserError("--note belongs to --approve or --request-changes.");
      return print({ lines: review.formatReview(t, review.readReview(store, t)) });
    }
    case "compare": {
      const { values, positionals } = args(rest, { campaign: { type: "string" }, json: { type: "boolean" } });
      const campaign = values.campaign === undefined ? undefined : parseCampaign(values.campaign).campaign;
      const reg = store.readRegistry().runs;
      const [a, b] = [runs.findRun(reg, need(positionals[0], "run_a"), campaign), runs.findRun(reg, need(positionals[1], "run_b"), campaign)];
      const keys = [...new Set([...Object.keys(a.params), ...Object.keys(b.params)])].map((k) => [`params.${k}`, a.params[k], b.params[k]] as const);
      const metrics = ["width", "height", "fps", "duration_s", "size_mb", "integrated_lufs", "true_peak_dbfs"].map((k) => [`metrics.${k}`, a.metrics[k], b.metrics[k]] as const);
      const rows = [["run_id", a.run_id, b.run_id] as const, ["stage", a.stage, b.stage] as const, ...keys, ...metrics];
      const same = (va: unknown, vb: unknown) => JSON.stringify(va) === JSON.stringify(vb);
      if (values.json) return printJson({ a, b, changed: rows.filter(([, va, vb]) => !same(va, vb)).map(([k]) => k) });
      // One line per row: a prompt's line breaks would tear the table apart.
      const cell = (v: unknown) => (v === undefined || v === null ? "—" : typeof v === "object" ? JSON.stringify(v) : String(v)).replace(/\s+/g, " ").slice(0, 44).padEnd(44);
      for (const [k, va, vb] of rows) console.log(`${k.padEnd(28)} ${cell(va)} ${cell(vb)}${same(va, vb) ? "" : "  ≠"}`);
      return;
    }
    case "music": {
      const { values, positionals } = args(rest, {
        out: { type: "string" }, duration: { type: "string" }, bpm: { type: "string", default: "120" }, sections: { type: "string", default: "0:groove" },
        bells: { type: "string", default: "" }, duck: { type: "string", default: "" }, seed: { type: "string", default: "817" },
      });
      // PowerShell splits an unquoted a,b,c into separate arguments; they would otherwise be dropped silently.
      if (positionals.length) throw new UserError(`Unexpected argument '${positionals[0]}'. Quote comma lists (--sections, --bells, --duck), e.g. --sections "0:tense,2:groove,5:outro".`);
      return print(await musicBed({
        out: need(values.out, "--out"), duration: Number(need(values.duration, "--duration")), bpm: Number(values.bpm), sections: values.sections,
        bells: values.bells, duck: values.duck, seed: Number(values.seed),
      }));
    }
    case "sfx": {
      const [sub, ...more] = rest;
      if (sub === "scan") {
        args(more, {});
        const lib = sfx.sfxLibrary();
        if (lib === sfx.bundledSfx() && !process.env.MOTIONMIND_SFX) {
          throw new UserError(`No SFX library of your own yet; the bundled pack (${lib}) is not scanned. Create category folders (e.g. ~/.motionmind/sfx/Pops/), or set MOTIONMIND_SFX, then scan.`);
        }
        return print(await sfx.scan(lib));
      }
      if (sub === "list") {
        const { values } = args(more, { category: { type: "string" }, query: { type: "string" }, unlicensed: { type: "boolean" } });
        const lib = sfx.sfxLibrary();
        const res = sfx.list(lib, values);
        return print(lib === sfx.bundledSfx() ? { lines: [...res.lines, "(MotionMind's bundled SFX pack, CC0 — add your own library via MOTIONMIND_SFX)"] } : res);
      }
      if (sub === "check") {
        const { positionals } = args(more, {});
        const res = await checkSfx(store, { campaign: need(positionals[0], "Campaign"), version: need(positionals[1], "Version") });
        print(res);
        if (!res.ok) process.exitCode = 1;
        return;
      }
      throw new UserError(`Unknown sfx subcommand: ${sub ?? "(none)"} (scan | list | check)\n\n${HELP}`);
    }
    case "usage": {
      const { values } = args(rest, { campaign: { type: "string" }, json: { type: "boolean" } });
      const campaign = values.campaign === undefined ? null : parseCampaign(values.campaign).campaign;
      const turns = readUsage(store).filter((e) => !campaign || e.projects.includes(campaign));
      const clips = readClips(store).filter((c) => !campaign || c.project === campaign);
      const agents = Object.fromEntries((["claude", "codex"] as const).map((a) => [a, sumUsage(turns.filter((e) => e.agent === a))]));
      if (values.json) return printJson({ agents, clips });
      for (const [name, s] of Object.entries(agents)) {
        console.log(`${name.padEnd(8)} ${String(s.messages).padStart(5)} messages · ${s.input.toLocaleString("en")} tokens in (${s.cached.toLocaleString("en")} cached) · ${s.output.toLocaleString("en")} out${s.cost_usd === null ? "" : ` · ≈ $${s.cost_usd.toFixed(2)} at API prices`}`);
      }
      for (const r of clips) console.log(`${`${r.project}/${r.version ?? "(no version)"}`.padEnd(44)} ${[r.model, r.credits != null && `${r.credits} credits`, r.tokens != null && `${r.tokens} tokens`, r.cost_usd != null && `$${r.cost_usd}`].filter(Boolean).join(" · ")}`);
      console.log("Agents: only messages sent in the Studio's chat are counted.");
      return;
    }
    case "higgsfield": {
      const [sub, ...more] = rest;
      const { values, positionals } = args(more, { campaign: { type: "string" }, version: { type: "string" } });
      if (sub === undefined || sub === "status") {
        const a = await higgsfield.account();
        console.log({
          missing: `Not installed. Run: ${higgsfield.INSTALL}`,
          "signed-out": `Not signed in. Run: ${higgsfield.SIGN_IN}`,
          workspace: `Choose which workspace pays:\n${a.state === "workspace" ? a.workspaces.map((w) => `  higgsfield workspace set ${w.id}   # ${w.name}`).join("\n") : ""}`,
          error: a.state === "error" ? a.message : "",
          ready: a.state === "ready" ? `Connected · ${a.credits ?? "?"} credits${a.plan ? ` · ${a.plan}` : ""}` : "",
        }[a.state]);
        if (a.state !== "ready") process.exitCode = 1;
        return;
      }
      if (sub === "models") return (await higgsfield.models()).forEach((m) => console.log(`${m.type.padEnd(6)} ${m.job_type.padEnd(34)} ${m.display_name}`));
      if (sub === "model") {
        const m = await higgsfield.model(need(positionals[0], "Model"));
        console.log(`${m.display_name} (${m.type})`);
        for (const f of fieldsOf(m)) console.log(`  ${f.name.padEnd(20)} ${f.options.join("|") || f.kind}${f.initial ? `   default ${f.initial}` : ""}${f.required ? "   required" : ""}`);
        return;
      }
      if (sub === "recent") {
        for (const j of await higgsfield.recent(store)) console.log(`${j.id} ${j.status.padEnd(11)} ${j.model.padEnd(24)} ${j.href ? `saved ${j.href.slice(3)}` : j.prompt.replace(/\s+/g, " ").slice(0, 60)}`);
        return;
      }
      if (sub === "save") return print(await higgsfield.save(store, { job: need(positionals[0], "Job id"), campaign: need(values.campaign, "--campaign"), version: values.version }));
      throw new UserError(`Unknown higgsfield subcommand: ${sub} (status | models | model | recent | save). Generating is done in the Studio, on /higgsfield.`);
    }
    case "setup": {
      const { values, positionals } = args(rest, { "no-hyperframes-skill": { type: "boolean" }, force: { type: "boolean" } });
      console.log((await setupWorkspace({ dir: positionals[0] ?? ".", hyperframesSkills: !values["no-hyperframes-skill"], force: values.force })).join("\n"));
      return;
    }
    case "skill": {
      const { values, positionals } = args(rest, { global: { type: "boolean" }, force: { type: "boolean" } });
      if (positionals[0] !== "install") throw new UserError("Usage: motionmind skill install [--global] [--force]");
      const root = values.global ? os.homedir() : store.root;
      if (!values.global && !isDir(store.root)) throw new UserError("No workspace here; run `motionmind setup` or use --global.");
      console.log(installSkill(root, values.force).join("\n"));
      return;
    }
    case "doctor": {
      const res = await doctor();
      console.log(res.lines.join("\n"));
      if (!res.ok) process.exitCode = 1;
      return;
    }
    case "migrate":
      return print(runs.migrate(store));
    default:
      throw new UserError(`Unknown command: ${cmd}\n\n${HELP}`);
  }
}

main(process.argv.slice(2)).catch((err) => {
  console.error(err instanceof UserError ? err.message : (err as Error).stack ?? String(err));
  process.exit(1);
});
