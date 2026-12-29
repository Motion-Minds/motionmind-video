<div align="center">

<img src="https://raw.githubusercontent.com/Motion-Minds/motionmind-video/main/studio/public/brand/motionmind-symbol.svg" width="112" alt="MotionMind symbol">

# MotionMind

**Make videos with your AI coding agent. MotionMind tracks, measures and shows every version.**<br>
Promos, reels, product demos and tutorials built as HyperFrames projects by the agent you already use, with a local
studio to chat with it, review what it made and keep the version you like. Like MLflow, for renders.

[![npm](https://img.shields.io/npm/v/motionmind?color=c9f24d&labelColor=0e0f11&style=flat-square)](https://www.npmjs.com/package/motionmind)
[![License: MIT](https://img.shields.io/badge/license-MIT-c9f24d?style=flat-square&labelColor=0e0f11)](https://github.com/Motion-Minds/motionmind-video/blob/main/LICENSE)
[![Agent Skills](https://img.shields.io/badge/format-Agent%20Skills-c9f24d?style=flat-square&labelColor=0e0f11)](#how-the-skill-keeps-quality-up)
[![Engine](https://img.shields.io/badge/engine-HyperFrames-c9f24d?style=flat-square&labelColor=0e0f11)](https://github.com/heygen-com/hyperframes)
[![Works with](https://img.shields.io/badge/works%20with-Claude%20Code%20%C2%B7%20Codex%20%C2%B7%20Gemini%20CLI%20%C2%B7%20OpenCode-c9f24d?style=flat-square&labelColor=0e0f11)](#install)

<img src="https://raw.githubusercontent.com/Motion-Minds/motionmind-video/main/docs/gallery/walkthrough.gif" alt="30-second walkthrough: install and setup, brief the agent and pick a concept, approve the storyboard, the agent builds, checks and renders, then review, hand the next step back to the agent, compare and promote in MotionMind Studio" width="100%">

<sub>30-second walkthrough · <a href="https://github.com/Motion-Minds/motionmind-video/blob/main/docs/gallery/walkthrough.mp4">MP4 with sound (1.4 MB)</a> · made with MotionMind itself</sub>

[Chat](#chat-with-your-agent-right-in-the-studio) · [What you get](#what-you-get) · [Quick start](#quick-start) · [Step by step](#step-by-step) · [Workflow](#workflow) · [Example prompts](#example-prompts) · [Studio](#the-studio) · [Install](#install) · [FAQ](#faq)

</div>

---

## Chat with your agent, right in the Studio

No terminal needed: the Studio opens with a box that asks what you want to make. Write it, drop in a picture, and the new
version appears next to the old one.

<img src="https://raw.githubusercontent.com/Motion-Minds/motionmind-video/main/docs/gallery/studio-chat.gif" alt="In MotionMind Studio an iced coffee picture is dropped on the chat panel; Claude Code builds, checks, renders and logs a new version, which is then opened and played" width="100%">
<sub>A real conversation with Claude Code, with the waiting time sped up. The panel uses the Claude Code or Codex already
installed on your computer. <a href="#chat-with-your-agent-in-the-studio">How it works and what it may do</a></sub>

### Also new

- 🪄 **Higgsfield.** Make AI videos and images with your own subscription: see the price, press **Generate**, and the result
  is saved as a version. [How it works](#higgsfield)
- 📥 **Import.** Drop in videos and images you finished elsewhere; your agent sorts them into campaigns.
  [How it works](#import-what-you-already-made)
- ↗️ **Continue in …** Copy one command and go on with a version in Claude Code, Codex, Gemini CLI or OpenCode.
- 📊 **Usage.** Tokens, credits and cost, for everything and for each project.
- ⚙️ **Settings.** Your agent, its language, connections, sound library and protected folders on one page.
- 📎 **Attachments.** Paste, drop or pick images, video, audio, fonts and documents. Videos come with a sheet of their
  frames, so the agent can see what is in them.
- 🕘 **Chat history.** Every chat is saved in your workspace. Reopen one after a restart and carry on where you
  stopped.
- 🧭 **Guided tour.** A one-minute walk through the Studio on your own versions, in English or Indonesian.
- 🤖 **AI clips with their recipe.** Model, prompt, seed and cost are kept with each generated clip, and Compare shows
  what changed.

---

## Why

AI agents can already write a motion graphic. What goes wrong is everything around it: the agent skips straight to
code, every "small change" overwrites the version the client approved, nobody knows which render was the good one,
the audio is at a random level, and the next chat starts from zero.

MotionMind gives the agent a **production process** and gives you a **record of it**:

- a bundled agent skill that makes the agent work like a studio — concepts first, storyboard second, build, review,
  render, with you approving each gate;
- a CLI that turns every render into a frozen, measured **version** (video, contact sheet, source snapshot, loudness,
  parameters, checksum);
- a local **Studio** where you watch, compare side by side, leave time-stamped review comments, edit in HyperFrames
  Studio without code, hand notes back to your agent in a chat, and promote a version to production — videos and image
  deliverables alike.

## What you get

| | Part | What it does |
|---|---|---|
| 🧠 | **`motionmind` skill** | Four-gate workflow, HyperFrames rules, motion and sound guidance, QA checklist, screen-demo kit. Works with any agent that reads `SKILL.md`. |
| ⌨️ | **`motionmind` CLI** | `setup`, `init`, `render`, `log`, `promote`, `review`, `track`, `compare`, `inspect`, `archive`, `usage`, `higgsfield`, `music`, `sfx`, `doctor`. The agent calls it; you can too. |
| 🖥️ | **Studio** (`motionmind ui`) | Dashboard at `127.0.0.1:4310`: every version with player, 4:5 safe-area overlay, contact sheet, LUFS and QA status, parameters, stages, review comments and verdicts, compare, copy-as-prompt for your agent, docs. |
| 🗨️ | **Agent chat** | Brief, revise and ask from the Studio, with your own Claude Code or Codex. Knows which version is open, takes attachments, keeps its history. |
| 💬 | **Review** | Comments pinned to a moment in the video, resolve, **Approve / Request changes**; stored next to the version and read by the agent with `motionmind review`. |
| 🖼️ | **Image deliverables** | Carousels, covers and thumbnails are versions too: `motionmind log <folder>` records count, size, aspect ratio and checksum, with the same stages and promote. |
| 🎵 | **Music bed** | `motionmind music`: deterministic, sample-free 120 BPM beds with sections (tense, calm, groove, lift, outro), bells and ducking. |
| 🪄 | **Higgsfield** | Make AI videos and images with your own Higgsfield subscription from the Studio: see the price, press **Generate**, and the result becomes a version. Finished generations can be saved for free with `motionmind higgsfield save`. |
| 🔊 | **Starter SFX** | 22 CC0 sounds (clicks, pops, chimes, whooshes, risers, impacts) built in; plug in your own library any time. `motionmind sfx check` compares your sound plan with the video: missing, late, too loud or too quiet. For more, add [motionmind-sfx](https://github.com/Motion-Minds/motionmind-sfx). |
| 📡 | **Tracking** | Already working in HyperFrames Studio or another editor? `motionmind track` logs every render or export as a version. |

### What you can make

| | Output | Typical length |
|---|---|---|
| 🎬 **Promos & reels** | launches, app promos, campaign spots, 9:16 social | 6–30 s |
| 🖥️ **Product demos** | real product screenshots with a moving camera, cursor and highlights | 20–60 s |
| 🧭 **Tutorials & explainers** | chaptered walkthroughs, step-by-step how-tos, 16:9 or 9:16 | 30–90 s |
| 🔤 **Kinetic typography** | statements, announcements, hooks | 5–20 s |
| 📺 **Bumpers & end cards** | logo moments, CTAs, idents | 3–10 s |

Every version is a HyperFrames project (HTML + GSAP) rendered to MP4, so it can be reopened, edited visually in
HyperFrames Studio, and re-rendered identically later.

<img src="https://raw.githubusercontent.com/Motion-Minds/motionmind-video/main/docs/gallery/demo-frames.jpg" alt="Four frames of a 6-second demo promo for a fictional coffee brand" width="100%">
<sub>A 6-second 9:16 demo for the fictional <i>Demo Coffee</i> brand that ships in <code>shared/brands/demo/</code>:
built with <code>motionmind init</code>, music from <code>motionmind music</code>, three sounds from the starter pack,
rendered at −13.7 LUFS.</sub>

## Quick start

Requirements: macOS, Linux or Windows; Node.js 22+; `ffmpeg`/`ffprobe` on `PATH`; and an AI coding agent CLI.
HyperFrames and its headless Chrome are fetched on first use (Linux ARM64 needs a system Chromium, see
[Requirements](#requirements)).

```bash
npm i -g motionmind
motionmind setup my-studio        # workspace + motionmind skill + official HyperFrames skills
cd my-studio
motionmind doctor                 # Node, ffmpeg, Chrome, HyperFrames, skill, agent CLI
motionmind ui                     # Studio at http://127.0.0.1:4310 — keep it running
```

Then brief your agent, in whichever way you like:

**In the Studio.** Write what you want in the box on the home page (needs Claude Code or Codex, signed in once). Anything still missing on your computer is listed there, with the command to install it. First time here? **Take the tour** shows you around.

**In a terminal.** Open a second one in the same folder:

```text
$ claude            # or codex, gemini, opencode …
> Use the motionmind skill. I want a 15-second 9:16 promo for my coffee shop "Kopi Senja",
  message "great coffee, friendly prices", CTA kopisenja.id, music + SFX, no voice-over.
```

Expect a few rounds of conversation, not a one-shot: the agent stops at each gate and waits for you. In the Studio its answer then ends with
buttons for the replies it expects, and a finished version shows up in the conversation as a video.

## Step by step

Real recordings of MotionMind on the *Demo Coffee* brand that ships in `shared/brands/demo/` (terminal steps 1–4 from
0.3.1, Studio steps 5–6 from the current release). In steps 1–4 two versions made with the agent already exist (`v1-steam`
in production, `v2-first-sip` in staging), and an editor has exported a new cut. Every step below is a plain CLI command or a Studio click; your agent runs the same commands.

**1. Create a workspace and check the machine.** `setup` makes the store and installs the skill; `doctor` checks
Node, ffmpeg, HyperFrames with its Chrome, and your agent CLIs.

<img src="https://raw.githubusercontent.com/Motion-Minds/motionmind-video/main/docs/gallery/steps/1-setup.gif" alt="motionmind setup and motionmind doctor in a terminal" width="100%">

**2. Log a video, with QA.** Any `.mp4` becomes a measured version. The draft at −23.7 LUFS is refused for
production; the mixed cut is logged as `v3-ready-by-7` in staging (the default).

<img src="https://raw.githubusercontent.com/Motion-Minds/motionmind-video/main/docs/gallery/steps/2-log.gif" alt="motionmind log refusing a quiet draft for production, then logging the final cut as staging" width="100%">

**3. Promote.** `v3` goes live; the previous production version of the same aspect ratio is archived, and both
steps are written to the campaign's `LOG.md`.

<img src="https://raw.githubusercontent.com/Motion-Minds/motionmind-video/main/docs/gallery/steps/3-promote.gif" alt="motionmind promote to production, list shows v1 archived, LOG.md shows the promotion" width="100%">

**4. Track an editor's export folder.** After `track`, every new `.mp4` there becomes a version by itself while
`motionmind ui` or `motionmind watch` runs (`watch --once` here for a single pass).

<img src="https://raw.githubusercontent.com/Motion-Minds/motionmind-video/main/docs/gallery/steps/4-track.gif" alt="motionmind track an export folder, a new file is autologged as a staging version" width="100%">

**5. Review in the Studio.** Open a version: player, QA status, the 4:5 safe-area overlay, and comments pinned to a
moment (click the time to jump there). **Use in chat** hands the open comments to your agent as a ready-made prompt.

<img src="https://raw.githubusercontent.com/Motion-Minds/motionmind-video/main/docs/gallery/steps/5-studio.gif" alt="MotionMind Studio: a version plays with the 4:5 safe-zone overlay, a review comment jumps to its moment, and the revision prompt opens in the agent chat" width="100%">

**6. Compare.** A version's **Compare** button opens it next to its previous version, picked automatically; play both
in sync and read what changed.

<img src="https://raw.githubusercontent.com/Motion-Minds/motionmind-video/main/docs/gallery/steps/6-compare.gif" alt="Compare page: B is suggested as the version before A, both videos play in sync, the diff table highlights changes" width="100%">

## Workflow

```mermaid
flowchart LR
  A[Brief<br>goal, audience,<br>format, CTA] --> B[3 concepts<br>plan/concepts.md]
  B --> G1{Gate 1<br>you pick}
  G1 --> C[Storyboard + style<br>per second, TASTE.md]
  C --> G2{Gate 2<br>you approve}
  G2 --> D[Build<br>motionmind init<br>scenes, check, snapshot]
  D --> E[Draft render<br>logged as staging]
  E --> G3{Gate 3<br>you review in Studio<br>or HyperFrames Studio}
  G3 -->|notes| D
  G3 --> F[Render + QA<br>−14 LUFS, safe area,<br>determinism]
  F --> G4{Gate 4<br>you promote}
  G4 --> H[production]
```

1. **Brief the agent.** Product, audience, format and length, audio (music only, voice-over coming, temporary TTS),
   CTA, what must be on screen. Put the logo, fonts and product screenshots in `shared/brands/<brand>/`.
2. **Pick a concept.** Two or three genuinely different stories in words, written to `plan/concepts.md`.
3. **Approve the storyboard.** A per-second table, and the style locked in `TASTE.md` (palette with roles, type,
   easing, music) so later versions look and move the same.
4. **Let it build.** `motionmind init` creates the version folder; the agent writes one scene per file, runs
   HyperFrames `check` and `snapshot` after every change, and looks at the frames.
5. **Review.** Watch the draft in the Studio and leave comments at the exact second (or for the whole version), then
   **Approve** or **Request changes**; the agent reads them with `motionmind review` and fixes them in the next version.
   Or press **Edit in HyperFrames** to change text, timing or audio without code; while you edit, the version is
   locked for the agent.
6. **Promote.** After QA (−14 LUFS ±0.5, true peak ≤ −1 dBFS, 9:16 safe area, CTA held), you move it to production;
   the previous production version of the same aspect ratio is archived, never deleted. The loudness rules are
   enforced: a version that misses them is refused for production unless you override it (`--force`, or the checkbox
   in the Studio), and the override is written to `LOG.md`.

> **Tip:** a new message or audience is a new **campaign**; a new hook, style, music or ratio for the same message is a
> new **version** (`v2-…`) in the same campaign. Rendered versions are never overwritten.

## Example prompts

```text
Use the motionmind skill. A 30-second 9:16 promo for our note-taking app. Logo and screenshots are in shared/brands/notely/.
```
```text
Use the motionmind skill. A 45-second 16:9 product tour of our HR dashboard from the captures in shared/brands/acme/captures/,
camera following the clicks, music + SFX.
```
```text
Use the motionmind skill. Kinetic typography for our festival: "City of Sound, 3 nights, 48 stages". Loud, 9:16, 12 seconds.
```
```text
Continue acme/launch-15s: make v2 with a new hook that starts from the problem; keep the style from TASTE.md.
```
```text
Revise acme/launch-15s v2: the CTA is too small and the second scene is rushed. Render again when fixed.
```

**Getting better results**

- Give real brand material: logo files, fonts, palette, product screenshots at 2× resolution.
- Say the format, the length and the one thing the viewer must remember. Short text wins.
- References are for rhythm and technique, never for copying layouts, colours or assets.
- Start a new chat per new video; resume an old one by naming its campaign — the agent reads `TASTE.md`,
  `PROGRESS.md` and `LOG.md` first.

## The Studio

`motionmind ui` serves a local dashboard over the workspace (it only binds to `127.0.0.1`).

### Chat with your agent in the Studio

Click **What do you want to make?** on the home page, press ⌘K (Ctrl K) or use **+ New video** on any page, and write your
request in the popup. To go on with something you made before, pick its picture above the box first. It talks to the [Claude Code](https://code.claude.com/docs/en/setup) or
[Codex](https://developers.openai.com/codex/cli) installed on your computer, with its own sign-in. It knows which version you
have open, shows each step while it works, and can be stopped at any time.

The popup then shows the conversation, where you answer and follow up. **Minimise** it to look around: a small button in the
corner shows how long the agent has been working, and tells you when it has answered. On a version and on Compare the
conversation opens beside the page instead, so you can keep watching.

A version page has its own box: write what should change, press **Make v2**, and the agent makes the next version from the one
you are looking at. Every request starts a new chat; earlier ones are behind the clock button. The full list of
projects in the popup, and the links on a campaign, are the ways to bring your own project: track a folder, copy it in, or start
empty.

<table>
<tr>
<td width="50%"><img src="https://raw.githubusercontent.com/Motion-Minds/motionmind-video/main/docs/gallery/studio-chat.jpg" alt="Codex answers in the chat which review comments are still open on the version beside it"><br><b>Ask about what is on screen</b><br><sub>Here Codex reads the review comments that are still open on the version you are looking at. <b>Read only</b> looks and answers without changing anything.</sub></td>
<td width="50%"><img src="https://raw.githubusercontent.com/Motion-Minds/motionmind-video/main/docs/gallery/studio-history.jpg" alt="Chat history with earlier conversations, each with its agent and time"><br><b>Pick up an earlier chat</b><br><sub>Chats are saved in the workspace (<code>.chats/</code>, kept out of git). Reopen, continue or delete them behind the clock button.</sub></td>
</tr>
</table>

**Attachments.** Paste images, video or audio into the message, drop them on the box, or press the paperclip (up to 2 GB
per file). They go to `shared/uploads/`, and the agent copies what it uses into the version's project. Agents cannot watch a
video or hear audio; for a video of up to 5 minutes they get a picture of its frames. Deleting a chat leaves its attachments
there.

**What it may do**

| | Can edit | Read only |
|---|---|---|
| **Claude Code** | Changes files in the workspace and runs `motionmind`, `ffprobe` and `npx hyperframes`. Anything else is refused unless your own Claude Code rules allow it. | Looks at files and answers |
| **Codex** | Changes files in the workspace, in its sandbox and without internet access. HyperFrames cannot run there, so create and render versions with the Studio's buttons, or allow Codex to do it (below). | Looks at files and answers |

The chat is off when the Studio is started with a `--host` that other computers can reach.

<details>
<summary>Let Codex create, check and render versions by itself</summary>

Create `~/.codex/rules/motionmind.rules`, with the HyperFrames version from your projects' `package.json`:

```python
prefix_rule(pattern = ["motionmind"], decision = "allow")
prefix_rule(pattern = ["npx", "hyperframes@0.8.214"], decision = "allow")
prefix_rule(pattern = ["npx", "-y", "hyperframes@0.8.214"], decision = "allow")
```

These commands then run outside Codex's sandbox without asking, in **every** Codex session on your computer, not only in the
Studio. *Read only* ignores the rule. Delete the file to undo it.

</details>

Using another agent? Every prompt in the Studio can be copied into it.

### Continue in your own agent

**Continue in …** on a campaign or a version copies one command. Paste it in a terminal: Claude Code, Codex, Gemini CLI or
OpenCode opens in the workspace, reads where the project stands, and waits for what you want. The arrow beside it lists the
other agents on your computer, a summary to paste into ChatGPT or another chat, and **Copy path**. The Studio only copies; it
never opens a terminal. Choose the agent, and the language it answers in, under **Settings**.

### Import what you already made

Click **Import**, drop finished videos and images on it, or paste the path of a folder. Your agent looks at what is there, skips
duplicates and copies the rest into campaigns as **archived** versions, with their original date and location. The originals stay
where they are. In a terminal, `motionmind inspect` shows what is there and `motionmind archive` copies it in.

### Higgsfield

The **Higgsfield** page makes AI videos and images with your own Higgsfield subscription, through its official CLI:

```bash
npm install -g @higgsfield/cli
higgsfield auth login
```

Pick a model, see what it costs in credits, and press **Generate**. The result becomes the campaign's next version, with its
model, prompt, seed and credits. Generations you already have can be saved as a version for free. Your agent can fill in the
form for you, but MotionMind gives it no command that spends credits: that takes your click.

### Usage

Every answer in the chat shows the tokens it took. A version and a campaign show their own totals, and the **Usage** page adds up
all chats and AI clips. With Claude Code you also see what the tokens would cost at API prices; with a subscription you do not pay
that amount. Only agents started from the Studio are counted, not sessions in your own terminal.

### Take the tour

**Take the tour** in the sidebar walks through asking for a video, briefing an agent, review, stages and Compare on your own
versions, in about a minute. Switch between English and Indonesian on its card.

<img src="https://raw.githubusercontent.com/Motion-Minds/motionmind-video/main/docs/gallery/studio-tour.jpg" alt="The guided tour highlights the review panel of a version, with a card that explains it" width="100%">

### The pages

<table>
<tr>
<td width="50%"><img src="https://raw.githubusercontent.com/Motion-Minds/motionmind-video/main/docs/gallery/studio-runs.jpg" alt="All versions with stage, resolution and loudness"><br><b>All versions</b><br><sub>Below the box on the home page: every version with stage, resolution, loudness and engine, with search and filters by brand, campaign and stage (kept in the URL).</sub></td>
<td width="50%"><img src="https://raw.githubusercontent.com/Motion-Minds/motionmind-video/main/docs/gallery/studio-compare.jpg" alt="Two versions side by side"><br><b>Compare</b><br><sub>Two versions played in sync, with a table of what changed: parameters, loudness, size. Pick A and B is suggested (its previous version); versions are listed by campaign, newest logged first.</sub></td>
</tr>
<tr>
<td><img src="https://raw.githubusercontent.com/Motion-Minds/motionmind-video/main/docs/gallery/studio-run.jpg" alt="One version with player and details"><br><b>Version page</b><br><sub>Player with 4:5 safe-area overlay, contact sheet, breakdown, parameters, stage, Edit in HyperFrames, Render, <b>What should change?</b> (your agent makes the next version from it; prompts for another agent can be copied), and a Review panel: comments at a video time (click to jump), resolve, Approve / Request changes, keyboard shortcuts.</sub></td>
<td><img src="https://raw.githubusercontent.com/Motion-Minds/motionmind-video/main/docs/gallery/studio-docs.jpg" alt="Skill documentation inside the Studio"><br><b>Docs</b><br><sub>The skill and its references, readable by you exactly as the agent reads them. Plus a Starter kit that turns a brief into a prompt.</sub></td>
</tr>
</table>

**Images.** Versions without an `.mp4` that hold `.png`/`.jpg`/`.webp` files (carousels, covers, thumbnails) have their
own page. Log one with `motionmind log <run folder or export folder> --campaign b/c` or the form on its version page and it
gets a stage like a video: the format is the most common aspect ratio among its files (4:5, 1.91:1, …), there is no
loudness gate, and promoting images archives only the previous production images of that ratio — never the
campaign's video.

### MotionMind, the MLflow way

| MLflow | MotionMind |
|---|---|
| tracking store (`mlruns/`) | workspace with `motionmind.store.json` (or `~/.motionmind`, or `$MOTIONMIND_STORE`) |
| experiment | campaign `<brand>/<campaign>` |
| run · params · metrics · artifacts | version `v<N>-<slug>` · composition, variables, CLI version · LUFS, true peak, duration, render time · `video.mp4`, contact sheet, `src/` snapshot |
| `mlflow.autolog()` | `motionmind track` + `motionmind ui` / `watch`: every render in a tracked project is logged |
| `mlflow.log_*` | `motionmind log <video> --param k=v --metric k=n` |
| model registry stages | `staging` (default) → `production` → `archived`, one production version per output kind (video / images) and aspect ratio; video production requires passing QA |
| — | `motionmind review`: reviewer comments with a video time and an approve / request-changes verdict per version |
| `mlflow ui` | `motionmind ui` |

### Already working in HyperFrames Studio or another editor?

Let MotionMind just keep the record — every render or export becomes a version:

```bash
motionmind track ~/Movies/HyperFrames/my-video --campaign acme/launch-15s   # HyperFrames: watches renders/
motionmind track ~/Exports/premiere --campaign acme/launch-15s-cut          # any editor: watches new .mp4 files
motionmind log ./final.mp4 --campaign acme/launch-15s --param hook="Stock running low?"
motionmind compare acme-launch-15s-v1 acme-launch-15s-v2
motionmind promote acme-launch-15s-v2 --stage production
motionmind review acme/launch-15s v2-calmer   # comments + verdict left in the Studio, for your agent
```

### Generating video with an AI model?

Record how each clip was made, so you can see which prompt, model or seed gave the version you kept:

```bash
motionmind log ./clip.mp4 --campaign acme/launch-15s --model veo-3 --prompt-file prompt.txt --seed 42 --cost 0.35
motionmind compare acme-launch-15s-v1 acme-launch-15s-v2 --json   # both entries + the fields that changed
```

<img src="https://raw.githubusercontent.com/Motion-Minds/motionmind-video/main/docs/gallery/studio-ai.jpg" alt="Compare table of two AI-generated clips: model, prompt, seed and cost are marked as changed" width="100%">
<sub>Part of the same comparison in the Studio, with example values.</sub>

For automatic logging, have your generation script write `clip.gen.json` before `clip.mp4` in a tracked folder:

```json
{ "model": "veo-3", "prompt": "Slow push-in on a coffee cup", "seed": "42", "cost_usd": 0.35 }
```

All fields are optional; `credits` and `tokens` work too. Put long seeds in quotes: JSON numbers lose digits above 2^53.

## Install

### npm (recommended)

```bash
npm i -g motionmind        # or run any command with npx motionmind …
motionmind setup my-studio
```

`setup` creates the workspace (`motionmind.store.json`, `projects/`, `shared/brands/`, `AGENTS.md`, `CLAUDE.md`),
copies the skill to `.agents/skills/motionmind` with a link at `.claude/skills/motionmind`, and runs
`npx hyperframes skills` to install the official HyperFrames skills into your agents' global skill folders (in your
home directory; skip with `--no-hyperframes-skill`). Update the motionmind skill later with `motionmind skill install`
(add `--global` to install it into `~/.agents` and `~/.claude` instead).

The package carries the Studio's Next.js + React runtime (about 330 MB installed, most of it Next.js and its native
compiler), so the first install takes a few minutes on a slow connection.

### From source

```bash
git clone https://github.com/Motion-Minds/motionmind-video.git && cd motionmind-video/studio
npm install && npm run build && npm link     # provides the motionmind command
```

### The skill only

The skill is a plain Agent Skills folder: `studio/skills/motionmind/` (`SKILL.md`, `references/`, `assets/`). It still
needs the `motionmind` CLI on `PATH` for its commands.

| Agent | Where it goes |
|---|---|
| Claude Code | `.claude/skills/motionmind` in the project, or `~/.claude/skills/motionmind` |
| Codex CLI · OpenCode · omp | `.agents/skills/motionmind` or `~/.agents/skills/motionmind`, or reference it from `AGENTS.md` |
| Gemini CLI · Cursor · others | copy into the project and reference `SKILL.md` from `GEMINI.md`, `.cursor/rules`, or the system prompt |

> Install **one copy** per scope. `motionmind skill install` refuses to overwrite a folder it did not create unless
> you pass `--force`.

### The workflow skill: motionmind-use

[**motionmind-use**](https://github.com/Motion-Minds/motionmind-use) is a second, separate skill about the record
rather than the video: the store, versions, registry, stages, QA gate, frozen versions, autolog and compare, so the
agent can answer *"which command, and why was it refused?"*. Any agent, any OS:

```bash
npx skills add Motion-Minds/motionmind-use -g
```

The [motionmind-use README](https://github.com/Motion-Minds/motionmind-use#install) also has a curl / PowerShell
one-liner and the Claude Code plugin route.

## Requirements

| To… | You need |
|---|---|
| Run the CLI and Studio | Node.js 22+ |
| Render, measure loudness, make contact sheets | `ffmpeg` + `ffprobe` on `PATH` |
| Render HyperFrames | nothing extra on macOS, Windows and desktop Linux x64 — `npx` fetches the pinned HyperFrames CLI and its headless Chrome. Minimal Linux (servers, Docker) also needs Chrome's system libraries; HyperFrames prints the exact `apt-get install` line, and Docker needs `--shm-size=1g`. **Linux ARM64** has no headless Chrome build: install Chromium (`apt install chromium`) and `export HYPERFRAMES_BROWSER_PATH=$(command -v chromium)`. |
| Make videos with an agent | an agent CLI that reads skills: Claude Code, Codex, Gemini CLI, OpenCode, … |
| Your own sound library | optional — a folder with one sub-folder per category, `MOTIONMIND_SFX=<folder>` |
| Nicer Studio fonts | optional — Satoshi and Geist files in `shared/ui-fonts/` (system fonts otherwise) |

`motionmind doctor` checks what rendering and the agent need and says what is missing; the Studio's home page shows the same.

## Commands

| Command | What it does |
|---|---|
| `motionmind setup [dir]` · `doctor` · `skill install [--global]` | create a workspace, check prerequisites, install/update the skill |
| `motionmind ui [--port] [--no-watch]` | Studio + autolog for tracked projects |
| `motionmind init b/c v1-slug --engine hyperframes [--resolution portrait\|landscape\|square]` | new version folder with a pinned HyperFrames project and brand assets |
| `motionmind import <dir> b/c v1-slug` | copy an existing HyperFrames project into a new version |
| `motionmind inspect <file\|folder>…` · `archive <file\|folder>… --campaign b/c [--together]` | bring in work you finished elsewhere: see what is there, then copy it in as archived versions with its original date and location. Duplicates are skipped, originals stay |
| `motionmind edit b/c [version] [--stop]` | open HyperFrames Studio on a version (or the tracked project); locks it for agents |
| `motionmind render b/c [version] [--force]` | render with the pinned CLI, make the contact sheet, measure, update the record; production/archived versions need `--force` |
| `motionmind log <video> --campaign b/c [--param k=v] [--metric k=n] [--stage staging\|production\|archived] [--force]` | record any video as a version; stage defaults to `staging`. AI-generated: `--model`, `--prompt`/`--prompt-file`, `--seed`, `--cost`, `--credits`, `--tokens` |
| `motionmind log <image\|folder> --campaign b/c [--title …] [--stage …]` | record an image deliverable (carousel, cover, thumbnail) as a version: a run folder is logged in place, other folders are copied; same stages and promote, no loudness QA |
| `motionmind track <dir> --campaign b/c [--backfill]` · `untrack` · `tracked` · `watch [--once]` | autolog renders of a project you edit elsewhere |
| `motionmind promote <run_id> --stage production\|staging\|archived [--force] [--campaign b/c]` · `list [--json]` · `compare <a> <b> [--campaign b/c] [--json]` | registry operations; production requires passing QA |
| `motionmind review b/c <version> [--comment "…" --at <s>] [--resolve <id>] [--approve\|--request-changes --note "…"]` | the version's review: comments pinned to a video time and a verdict, also left from the Studio version page |
| `motionmind music --out x.wav --duration 15 --sections "0:tense,2:groove,5:outro"` | deterministic music bed; section numbers are bars (0-based), not seconds |
| `motionmind higgsfield [models\|model <id>\|recent\|save <job_id> --campaign b/c]` | Higgsfield connection and credits, models, your latest generations; `save` keeps one as a version. Generating is done in the Studio |
| `motionmind usage [--campaign b/c] [--json]` | tokens used by the agents in the Studio's chat, and credits and cost of AI clips |
| `motionmind sfx list [--query]` · `sfx scan` | SFX catalogue (built-in CC0 pack, or your library) with each sound's peak and loudness |
| `motionmind sfx check b/c <version>` | compare the plan (`plan/sfx.md`) with the version's audio clips: missing, late, too loud or too quiet |

## How the skill keeps quality up

- **Gates before code** — concepts, then storyboard and style; nothing is built before you choose.
- **One version, one folder** — new direction means `v<N+1>`; approved renders are frozen with their source, assets
  and pinned CLI, so they re-render identically.
- **Look at the output** — HyperFrames `check` and `snapshot` after every change; the agent opens the frames and the
  contact sheet before saying "done".
- **Style memory** — palette with colour roles, type, easing and music live in `TASTE.md`; feedback becomes rules there.
- **Determinism** — no randomness or clocks in scenes; the same render twice gives identical frames.
- **Sound that's measured** — −14 LUFS ±0.5 integrated, true peak ≤ −1 dBFS, read from the rendered file every time.
  `log` and `render` warn when a video misses it, and promotion to production is refused (override: `--force`, which
  is written to `LOG.md`). Silent videos pass.
- **Phone-safe layout** — 9:16 text and CTA inside y 285–1635, body text ≥ 28 px, CTA held still at the end.
- **Edit lock** — while you edit in HyperFrames Studio, the agent does not touch the project; afterwards it reads
  your changes first.
- **Rights** — only assets the user owns or can license; every sound and download has its source recorded.

Full detail: `studio/skills/motionmind/SKILL.md` and `references/` (workflow, HyperFrames, motion, sound, QA, screen demo).

## Repository layout

```
studio/                          the npm package "motionmind"
  skills/motionmind/             the agent skill: SKILL.md, references/, assets/screen-kit.js
  core/                          store, runs, HyperFrames adapter, media, music, SFX, setup
  cli/                           the motionmind command
  app/ components/ lib/          the Studio (Next.js)
  sfx/                           CC0 starter sound pack + catalog.json
  starter-kits/ templates/       prompt kits and campaign templates
  public/brand/                  MotionMind logo
shared/brands/demo/              example brand kit (palette, colour roles, logo)
shared/brands/motionmind/        MotionMind brand kit
AGENTS.md                        instructions for agents working in this repo / store
scripts/                         export_oss.py, brand-capture notes
docs/gallery/                    README images
```

## FAQ

<details>
<summary><b>Does MotionMind generate the video by itself?</b></summary>

No. Your AI agent writes the video, following the `motionmind` skill; MotionMind provides the process, the commands,
the record and the Studio. That is also why it works with whichever agent and model you prefer.
</details>

<details>
<summary><b>Do I need an API key for the chat? What does it cost?</b></summary>

No key is needed. MotionMind starts the Claude Code or Codex on your computer, which uses the account you signed in with
there, so a chat counts towards that plan's limits like any other session. MotionMind never sees your sign-in.
</details>

<details>
<summary><b>Can I chat with Gemini CLI, OpenCode or another agent?</b></summary>

Not in the panel yet: it supports Claude Code and Codex. Other agents work from their own terminal or app, in the same
workspace, and **Continue in …** on a campaign or version copies the command that starts them there.
</details>

<details>
<summary><b>Is the output a video file?</b></summary>

Yes, an H.264 `video.mp4` per version, next to its contact sheet and the HyperFrames source that produced it.
</details>

<details>
<summary><b>Can I change a video without code?</b></summary>

Yes. Press **Edit in HyperFrames** on a version (or run `motionmind edit`) to open HyperFrames Studio: timeline, text
variables, audio clips. Then render again from the Studio.
</details>

<details>
<summary><b>Does it run on Windows and Linux?</b></summary>

Yes: macOS, Windows and Linux (x64 and ARM64). On Linux ARM64 there is no headless Chrome build, so install Chromium
and set `HYPERFRAMES_BROWSER_PATH`; minimal Linux images also need Chrome's system libraries (HyperFrames prints the
`apt-get` line). In PowerShell, quote comma lists: `--sections "0:tense,2:groove"`. `motionmind doctor` checks the
rest.
</details>

<details>
<summary><b>I already made videos in HyperFrames Studio, Premiere or CapCut. Can I still use it?</b></summary>

Yes. `motionmind track <folder> --campaign <brand>/<campaign>` records every new render or export; `motionmind log`
records a single file. To bring in a pile of finished work at once, use **Import** in the Studio.
</details>

<details>
<summary><b>Are the sounds and music safe for client work?</b></summary>

The built-in pack is CC0 (Kenney's Interface Sounds plus sounds synthesised for MotionMind) and the music bed is
generated from code. Sounds you add are yours to license; `motionmind sfx list --unlicensed` shows what has no
licence recorded.
</details>

<details>
<summary><b>Does anything leave my machine?</b></summary>

The Studio binds to `127.0.0.1`, answers only loopback host names (so a web page cannot reach it through DNS
rebinding), and accepts form posts only from its own pages. Workspace HTML, SVG and Markdown are shown sandboxed, so a
file an agent wrote cannot act as the Studio. HyperFrames is run with telemetry off. Your agent, also in the
chat, sends what it reads (your messages, attachments and workspace files) to its own model provider as usual. If you use
Higgsfield, your prompts and the pictures you pick go to Higgsfield. Chats and
attachments are stored only in your workspace, as plain files. See [`SECURITY.md`](https://github.com/Motion-Minds/motionmind-video/blob/main/SECURITY.md).
</details>

<details>
<summary><b>Can I use other skills?</b></summary>

Yes. Skills in `~/.agents/skills/` or `.agents/skills/` (Remotion, the official HyperFrames skills, your own brand skills)
sit next to `motionmind`; the agent picks whichever fits the request.
</details>

## Contributing

Issues and pull requests are welcome. Behaviour lives in `studio/core/` (the CLI and Studio share it); a rule for the
agent goes in `studio/skills/motionmind/`, with the failure it prevents. Run `npm run typecheck`, `npm test` and
`npm run build` in `studio/` (tests use Node's built-in runner; Node 22.18 or newer). Releases to npm follow
[`RELEASING.md`](https://github.com/Motion-Minds/motionmind-video/blob/main/RELEASING.md).

## License

[MIT](https://github.com/Motion-Minds/motionmind-video/blob/main/LICENSE) © 2026 Vinzzztty. The MotionMind name and logo identify the project and are not covered by the MIT
licence. Third-party tools and the starter sounds keep their own licences — see [`NOTICE.md`](https://github.com/Motion-Minds/motionmind-video/blob/main/NOTICE.md).
