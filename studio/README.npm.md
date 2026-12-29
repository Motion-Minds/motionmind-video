<img src="https://raw.githubusercontent.com/Motion-Minds/motionmind-video/main/studio/public/brand/motionmind-symbol.svg" width="72" alt="MotionMind symbol">

# motionmind

Make videos with your AI coding agent and [HyperFrames](https://github.com/heygen-com/hyperframes), and keep every
render as a tracked, comparable version.

[![npm](https://img.shields.io/npm/v/motionmind?color=c9f24d&labelColor=0e0f11&style=flat-square)](https://www.npmjs.com/package/motionmind)
[![License: MIT](https://img.shields.io/badge/license-MIT-c9f24d?style=flat-square&labelColor=0e0f11)](https://github.com/Motion-Minds/motionmind-video/blob/main/LICENSE)

<img src="https://raw.githubusercontent.com/Motion-Minds/motionmind-video/main/docs/gallery/walkthrough.gif" alt="Install, brief the agent, approve the storyboard, render, then review and promote in MotionMind Studio" width="100%">

This package gives you three things:

- **`motionmind` skill** for Claude Code, Codex, Gemini CLI, OpenCode and other agents that read `SKILL.md`: a
  four-gate workflow (concepts → storyboard → review → production), HyperFrames rules, motion and sound guidance, QA.
- **`motionmind` CLI**: creates versions, renders them with a pinned HyperFrames, measures loudness, records everything,
  and refuses to promote a version that misses the loudness rules unless you override it.
- **MotionMind Studio** (`motionmind ui`): a local dashboard to watch, review, compare and promote versions, and to chat
  with the Claude Code or Codex on your computer: attach a picture or clip, say what to change, and the new version
  appears. New here? It has a guided tour. It also imports work you finished elsewhere, makes AI clips with your own
  Higgsfield subscription, shows tokens and credits used, and hands a project over to your agent in a terminal.

<img src="https://raw.githubusercontent.com/Motion-Minds/motionmind-video/main/docs/gallery/studio-chat.gif" alt="A picture is dropped on the chat panel in MotionMind Studio; Claude Code makes a new version with it" width="100%">

## Install

```bash
npm i -g motionmind
```

Runs on macOS, Linux and Windows. Requires Node.js 22+ and `ffmpeg`/`ffprobe` on `PATH`. HyperFrames and its headless
Chrome are fetched on first use. The package includes the Studio's Next.js runtime (about 330 MB installed).

- **Linux ARM64:** no headless Chrome build exists; install Chromium and
  `export HYPERFRAMES_BROWSER_PATH=$(command -v chromium)`. Minimal Linux images and Docker also need Chrome's system
  libraries (HyperFrames prints the `apt-get` line) and `--shm-size=1g`.
- **Windows PowerShell:** quote comma lists, e.g. `motionmind music … --sections "0:tense,2:groove"`.

## Quick start

```bash
motionmind setup my-studio     # workspace + motionmind skill (+ official HyperFrames skills)
cd my-studio
motionmind doctor              # checks Node, ffmpeg, Chrome, HyperFrames, skill, agent CLI
motionmind ui                  # Studio at http://127.0.0.1:4310
```

The Studio's home page lists anything `doctor` finds missing. Then write what you want in the box there, or start your agent in the same folder, and ask:

```text
Use the motionmind skill. A 15-second 9:16 promo for my coffee shop "Kopi Senja",
CTA kopisenja.id, music + SFX, no voice-over.
```

The agent stops at each gate for your decision (in the Studio you answer with a button); finished versions appear in the Studio.

`setup` also runs `npx hyperframes skills`, which installs the official HyperFrames skills into your agents' global
skill folders in your home directory. Skip it with `motionmind setup my-studio --no-hyperframes-skill`.

## Already have videos?

Any `.mp4` can be recorded, whatever made it:

```bash
motionmind track ~/Movies/HyperFrames/my-video --campaign acme/launch-15s   # every HyperFrames render becomes a version
motionmind track ~/Exports/premiere --campaign acme/launch-15s-cut          # every new .mp4 in an export folder
motionmind log ./final.mp4 --campaign acme/launch-15s --param skill_engine="my-skill"
motionmind log ./clip.mp4 --campaign acme/launch-15s --model veo-3 --prompt-file prompt.txt --seed 42 --cost 0.35   # AI-generated
```

## Commands

| Command | |
|---|---|
| `setup` · `doctor` · `skill install` | workspace, prerequisites, agent skill |
| `ui` · `watch` | Studio (loopback only, sandboxed workspace files) and autolog of tracked projects |
| `init` · `import` · `edit` · `render` | author, edit (HyperFrames Studio) and render versions; production/archived versions are frozen (`render --force` overrides) |
| `log` · `track` · `promote` · `list` · `compare` | record, stage and compare versions; new versions start as `staging`, production requires −14 ±0.5 LUFS and true peak ≤ −1 dBFS (`--force` overrides); `--campaign` narrows a bare version; `list` and `compare` take `--json` |
| `inspect` · `archive` | look at finished work from elsewhere, then copy it in as archived versions |
| `higgsfield` · `usage` | Higgsfield connection, models and saving results; tokens, credits and cost |
| `music` · `sfx` | deterministic music bed, CC0 starter SFX pack, SFX plan check |

`motionmind help` lists every option.

## Links

- Documentation, gallery and FAQ: https://github.com/Motion-Minds/motionmind-video
- Issues: https://github.com/Motion-Minds/motionmind-video/issues
- Changelog: https://github.com/Motion-Minds/motionmind-video/blob/main/CHANGELOG.md

MIT © 2026 Vinzzztty. The MotionMind name and logo are not covered by the MIT licence; third-party notices are in
`NOTICE.md`.
