# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

`AGENTS.md` (imported above, in Indonesian) holds the rules for using a checkout as a tracking store and making videos
in it. This file covers developing the `motionmind` package itself, which lives entirely in `studio/`.

## Commands

Run from `studio/`. Node 22.18+ is needed for development (tests and the source CLI rely on built-in type stripping);
`ffmpeg`/`ffprobe` must be on PATH or the tests that measure video are skipped.

```bash
npm ci
npm run typecheck        # two passes: Studio (tsconfig.json) and CLI/core (tsconfig.cli.json)
npm test                 # node:test, no build needed
npm run build            # next build + tsc → .next/ and dist/
npm run build:cli        # only dist/, enough for bin/motionmind.mjs
npm run dev              # Studio with hot reload on 127.0.0.1:4310 (no autolog)

node --test test/promote.test.ts                                   # one file
node --test --test-name-pattern="unknown run" test/promote.test.ts # one test
```

There is no linter. CI runs typecheck, test, build, a CLI smoke test and `npm pack --dry-run`.

Running the CLI while developing:

- `node bin/motionmind.mjs …` runs the compiled `dist/`; rebuild after changing `core/` or `cli/`.
- `MOTIONMIND_PACKAGE_DIR=$PWD node cli/main.ts …` runs from source. Without the variable, the package folder resolves
  one level too high (it is computed relative to `dist/cli/`), so templates, the skill and the version are not found.
  In PowerShell: `$env:MOTIONMIND_PACKAGE_DIR = $PWD; node cli/main.ts …`.
- The store is `$MOTIONMIND_STORE`, else the nearest parent with `motionmind.store.json`, else `~/.motionmind`. A fresh
  checkout has no marker, so the CLI and `npm run dev` use the real `~/.motionmind`. Point `MOTIONMIND_STORE` at a
  scratch folder when trying out anything that writes.

## Architecture

MotionMind is "MLflow for renders": an agent builds a HyperFrames project (HTML + GSAP), and each render becomes a
measured version in a file-based store. There is no database or background service.

- `core/` holds all behaviour. `cli/main.ts` parses arguments and prints; `app/actions.ts` parses forms and rewrites the
  result for people. Both call the same `core/` functions, which return a `Result` (`lines`, `href`, `runId`).
- `core/store.ts` owns the store: path resolution, `registry.json`, the marker file, locks, slug and version rules.
- `core/runs.ts` owns the run lifecycle: init, import, edit, render, log (video and images), promote, track, autolog.
- `core/hyperframes.ts` is the only place that drives the HyperFrames CLI, through `npx hyperframes@<version>`. New
  projects use `HF_VERSION`; existing ones use the version pinned in their own `package.json`.
- `core/generation.ts` validates how an AI-generated clip was made (model, prompt, seed, cost). The values live in the
  run's `params`, from `log` flags, the Studio form or a `<file>.gen.json` sidecar; a bad sidecar warns, never fails.
- `core/review.ts` keeps reviewer comments and the verdict in `runs/<version>/review.json`, next to the output and not in
  the registry. People write it from the Studio, agents through `motionmind review`.
- `core/sfx.ts` catalogues the sound library, which lives outside the store: `$MOTIONMIND_SFX`, else `sfx_library` in the
  store's `motionmind.config.json`, else `~/.motionmind/sfx`, else the bundled `studio/sfx/`.
- `core/sfx-check.ts` compares `plan/sfx.md` with a version's `<audio>` clips (there, on time, at its level), measured by
  `core/loudness.ts`. Keep it that small: everything further belongs in the separate motionmind-sfx repo, which reads the same plan.
- `lib/hub.ts` is the Studio's read layer. It combines the `projects/` tree with the registry on every request, so runs
  that exist on disk but were never logged also show up (`registry: null`).
- Autolog is a loop in the CLI process (`motionmind ui` / `watch`) that polls tracked projects with `scanTracked`. It
  tells the Studio it is alive through the `.autolog.json` heartbeat.
- `skills/motionmind/`, `starter-kits/` and `templates/` ship to users. The skill documents CLI commands and QA rules
  for agents, so changing either means updating the skill and `HELP` in `cli/main.ts` too.

The user-facing word for a run is **version**; `run` remains in code, paths and `run_id`.

### Invariants

- Expected failures throw `UserError`, whose message is shown as is. Anything else is treated as a bug.
- Change the registry only through `store.updateRegistry` (read-modify-write under a lock file, atomic rename). The lock
  is not re-entrant, so never nest it with `withRegistryLock`.
- Run folders are claimed with an atomic `mkdir` and never overwritten. A failed init, import or log removes only the
  folder it created itself.
- Validate and measure before copying, so a rejected log leaves nothing behind.
- Production needs −14 ±0.5 LUFS and true peak ≤ −1 dBFS (`core/qa.ts`; silent videos and images pass). `--force`
  overrides and is recorded in the campaign's `LOG.md`. Each campaign has one production version per output kind and
  aspect ratio; promoting archives the previous one.
- Production and archived videos are frozen: re-rendering needs `--force`, and a forced production render that fails QA
  drops back to staging.
- Deleting (`core/tidy.ts`) moves a version to `.trash/` in the store and is only offered by the Studio's buttons. Do not add a CLI
  command for it: the agent chat may run every `motionmind` command.
- State-changing operations append a line to the campaign's `LOG.md`.

### Studio specifics

- `proxy.ts` guards every request using `core/host.ts` (loopback hosts, same-origin writes). `/media` serves only
  `projects/` and `shared/`, sandboxed by CSP, because workspace files are untrusted. Keep both in place for new routes.
- The agent chat (`core/agent.ts`, `lib/agent-chat.ts`, `app/api/agent`) lets a web page start a coding agent, so its limits
  are fixed per agent: `claudeArgs` (no prompts, a short command list, no MCP servers) and `codexArgs` (its sandbox, no
  user config). Do not widen them from the client, and keep the chat off when `MOTIONMIND_ALLOWED_HOSTS` is set. Chat
  messages render through `renderChat`, which never loads images. Saved chats (`core/chats.ts`) are files an agent can write,
  so check what is read back: the session id becomes a command-line argument. Attachments
  (`core/uploads.ts`) arrive in parts below 10 MB, because `proxy.ts` makes Next buffer a body and silently cut off the rest.
- The Studio is agent-first: the popup (`screen` "ask" of the agent window) and `components/AgentBox.tsx` (campaign,
  version) send a message as a new conversation (`fresh`); the rest is discussed in the agent window. What it sends is built by `askMessage` in `lib/prompts.ts` and shown in
  the chat as is. The window (`components/AgentPanel.tsx`) is one `<dialog>` in the layout: a modal popup, or beside the page where
  there is a video to watch (`besidePage`); closed while the agent works, it leaves a small button. It is the only part connected to
  the server; the rest talks to it through `components/agent-client.ts`.
- The list of projects (`ProjectPicker` in `components/ProjectPicker.tsx`, data from `/api/projects`) is a modal `<dialog>` inside the
  agent window: it must be gone before the window closes, or the page stays blocked.
- What the chat shows besides the text comes from `lib/answers.ts`: the last line `[[reply|reply]]` that the brief in `core/agent.ts`
  asks for becomes buttons, and links to versions become cards (`components/AnswerVersions.tsx`, `/api/versions`). An answer can
  repeat untrusted text, so a button sends exactly what it says and nothing in an answer runs by itself.
- The checks in `core/checks.ts` (`computerChecks`, `renderChecks`) serve both `motionmind doctor` and the home page's list of what to
  set up (`components/Ready.tsx`, words in `lib/ready.ts`). `/api/ready` runs them, so it must never return account details.
- Cancelling a render is a route handler because Next runs server actions one at a time. Active renders live on
  `globalThis` (`lib/renders.ts`) because actions and routes can load separate copies of a module.
- Next.js 16 differs from older versions; `studio/AGENTS.md` says to read `node_modules/next/dist/docs/` before writing
  Next code. `next dev` regenerates that block.
- The guided tour (`lib/tour.ts` for steps and placement, `components/Tour.tsx`) finds elements by `data-tour="…"`. Keep
  those attributes when changing a panel; a missing one shows the step without a highlight.

### Import rules

- `core/` and `cli/` use relative imports with the `.ts` extension, which `tsc` rewrites for `dist/`. `@/` is for the
  Studio only.
- Tests run without a bundler, so a `lib/` module can be tested only if its runtime imports avoid `@/`
  (see `lib/prompts.ts`).
- Client components may import runtime values only from `core/` modules without Node imports (`qa.ts`, `timecode.ts`,
  `host.ts`, `attachments.ts`, `naming.ts`, `sign-in.ts`); from the others, import types only.

### Tests

`test/helpers.ts` provides `tempStore`, `seedRegistry`, `makeRun` and `runCli` (the CLI from source). Tests never call
the real HyperFrames: they put a fake `npx` script first on PATH.

CI only runs Ubuntu. On Windows, tests that need a fake `npx` or a fake agent are skipped, so render, cancel and
agent-chat turns are not covered there. Windows also refuses (`EPERM`) to open a file being deleted or to replace one that
is open elsewhere: write shared files through `writeAtomic` and `withLock`, which retry.

## Releases and the hub

This public repo is exported from a private hub by `scripts/export_oss.py`, which replaces everything in the destination
except `.git` and `studio/node_modules`. Changes made only here are lost on the next export unless they are also made in
the hub, and new top-level files must be added to the script's `FILES` or `DIRS`. Release steps are in `RELEASING.md`.

The npm README is `studio/README.npm.md`; `studio/README.md`, `LICENSE` and `NOTICE.md` are generated by `prepack`.
