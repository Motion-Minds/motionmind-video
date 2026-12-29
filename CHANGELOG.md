# Changelog

## Unreleased

### New

- **Make AI videos and images with your Higgsfield subscription.** The new **Higgsfield** page in the Studio shows your credits, lets you
  pick a model and its settings, and says what a generation costs before you press **Generate**. The result is saved as the campaign's
  next version, with its model, prompt and seed. It works through Higgsfield's own CLI (`npm install -g @higgsfield/cli`, then
  `higgsfield auth login`); no API key is needed.
- **Keep what you already made.** The page lists your latest generations, also those from higgsfield.ai or an agent's connector. Save one
  as a version for free, or **Animate** an image into a video.
- **Your agent prepares, you decide.** The agent in the chat answers with a link that fills in the form. It has no command that spends
  credits: `motionmind higgsfield` only shows the connection, models and results, and saves finished ones.
- **See what everything uses.** Under each answer in the chat stands how many tokens the message took, and with Claude Code what that would
  cost at API prices (with a subscription you do not pay it). A version's page shows the total that went into it, a project's page has
  its own total and history, and the new **Usage** page and `motionmind usage` add it all up. Clips from Higgsfield are saved with the credits they really cost. For other tools, record
  `--credits` or `--tokens` when logging, or put them in the `.gen.json` file.
- **A menu that fits a narrow window.** On a phone or in a portrait window the menu is a strip of icons at the side. The button at its top
  opens it with all the names; choosing something, Esc or a click beside it closes it again.
- **Settings in one place.** The new **Settings** page has your name in reviews, which agent to use, what it may do and the language it
  answers in when the Studio writes the message, whether your agents and Higgsfield are connected, the sound library, the folders
  MotionMind must never write in, and what is installed on this computer.
- **Import what you already made.** Drop finished videos and images on the new **Import** window, or paste a folder. Your agent looks what
  is there, skips duplicates and copies the rest into campaigns as archived versions, with their original date and location. The originals
  stay as they are. In a terminal: `motionmind inspect` and `motionmind archive`.
- **Continue in your own agent.** A campaign and a version have a **Continue in …** button that copies one command: paste it in a terminal and
  Claude Code, Codex, Gemini or OpenCode starts in the workspace and knows what you are working on. The arrow beside it also has a text for
  ChatGPT and other chats, and **Copy path**.

### Fixed

- On a Mac, saving a video or image as a version no longer takes room for a second copy when it is on the same disk.

## 0.5.12

The Studio starts with your agent: say what you want, answer it in one click, and follow the result. Twelve new features since
0.5.0, which is where the 12 in the version comes from.

### New

- **The Studio opens with your agent.** The home page asks what you want to make. Click the field (or press ⌘K / Ctrl K on any
  page) and a popup opens: write it in your own words, attach files, and the agent makes it. The popup becomes the conversation;
  **Minimise** it to look around, and a small button in the corner shows how long the agent has been working and when it has
  answered. Everything made so far is below, with a card while the agent works. Brand, campaign and version number are the
  agent's job unless you name them.
- **Go on with a project you already have.** The agent window starts with your last projects as pictures, next to **New video**;
  the full list, with a search, is one click further. Pick one and write what should happen: the agent is told which project and
  version you mean. During a conversation the folder button does the same.
- **Answer the agent with one click.** When the agent stops for a decision (which concept, whether the storyboard is right), its
  answer ends with buttons for the replies it expects, in your language; **Something else…** lets you write your own. A closed
  window then shows **Waiting for your answer** in the corner until you reply.
- **See the video in the conversation.** Under an answer about a finished version there is a card with the video, **Watch** and
  **Ask for changes**.
- **The same box on a version and a campaign.** Write what should change and press **Make v4**: the agent starts from the version
  you are looking at and leaves it as it is. Open review notes can be added with one click, and an empty version asks what it
  should be. Without an agent on the computer, the box copies the prompt instead.
- **See whether your agent is connected.** A dot next to the agent’s name, in the popup and in the chat, shows whether it is
  signed in. If the chosen one is not, the command to sign in is right there and the notice goes away when you come back
  from the terminal. It is also checked when an answer fails. `motionmind doctor` lists each agent.
- **The home page says what is missing.** On a computer that cannot make a video yet, it lists what to set up (ffmpeg, HyperFrames
  and its browser, an agent, signing in, the skill), each with the command to copy or where to download it. The list updates when
  you come back from the terminal and is gone once everything is there. `motionmind doctor` runs the same checks, and now also
  tells you when your agent is signed out.
- **Pin, archive and delete from the card.** Every card has three buttons. **Pin** keeps a version at the top in every order;
  **Archive** changes the stage of a logged version and moves it to the end of the list; **Delete** asks first and moves the version
  to the **Trash**, linked under the galleries, where you can restore it or delete it for good. Archiving a staging version and
  deleting have an **Undo**. A production version has to be archived before it can be deleted. Deleting is only possible in the Studio, so the
  agent in the chat has no command for it.
- **Sort your versions.** All versions, Video and Images can be sorted by stage (as before), newest, oldest, recently changed or
  name. The Studio remembers the order, and the cards show the date they are sorted by. "Created" is the earliest date known, so
  versions logged long after they were made are not all listed under the day they were logged.
- **Finding a version in a full workspace.** The row of campaign buttons, which grew with every campaign, is now one list grouped by
  brand (a whole brand can be chosen too), next to a search field and the stages with their counts. The number tiles on the home
  page are gone; the same numbers are in the filters and the sidebar.
- **Compare: play each version on its own.** Each card has its own Play button and position, with its own sound; **Play both** still
  runs them in step, from the moment you were looking at, and stays in reach while you scroll. Each card also shows the title, stage,
  QA and main details of its version, and a link to it. When A is the shorter one, B now plays on to its end.
  In the table, what differs is coloured instead of labelled "changed".
- **Check sound effects before rendering.** The agent writes `plan/sfx.md` (which moments get a sound, which stay silent) with the
  storyboard, and `motionmind sfx check <brand>/<campaign> <version>` compares it with the version's audio clips: missing or
  unplanned sounds, sounds that land late, and effects louder or quieter than planned, with the value to set.
  - `motionmind sfx list` shows where each sound peaks and how loud it is. Run `motionmind sfx scan` once to measure your own
    library.
  - The full tool, with the picture around each sound and rating by ear, is a project of its own:
    [motionmind-sfx](https://github.com/Motion-Minds/motionmind-sfx). It reads the same plan.

### Changed

- **A calmer agent window.** The popup and an empty chat are now the same: the projects and one box to write in, only as high as
  that. A dot shows whether the agent is signed in. Beside a version it suggests questions about that version.
- On a version and on Compare the conversation opens beside the page, so the video stays visible.
- Each box starts a new chat; the one before is behind the clock button.
- **+ New version** in the sidebar is now **+ New video** and opens the popup, also on phones, where it was off screen. Tracking a
  folder, copying a project in and starting empty are links in the list of projects.
- Versions made in the Studio always get the campaign's next free number; you only type an optional name. Before, typing
  `v1-summer` next to `v1-first-cut` made a second v1. After creating or copying a project, its version page opens.
- Starter kit: a brand can be typed for a new video, so the prompt also works in a new workspace.
- The sound guide no longer says to start a whoosh 0.1 s before the cut; with the bundled whooshes the peak came up to 0.3 s late.
- Studio build: no more "Dynamic filesystem access causes tracing of the whole project" warning from Turbopack.

### Fixed

- **Windows: logging no longer fails with `EPERM` when several processes use the workspace at once**, such as autolog
  writing the registry while the Studio reads it.
- **Windows: the agent chat shows workspace paths shortened and with `/`**, as on macOS and Linux.

## 0.5.0

Chat with your agent in the Studio, a guided tour, and a record of how AI-generated clips were made. 0.4.0 was tagged but
not published to npm, so an update from npm (0.3.2) also brings everything listed under 0.4.0.

- **AI-generated clips are recorded with how they were made.** `motionmind log` takes `--model`, `--prompt` (or
  `--prompt-file`), `--seed` and `--cost`; the Studio's log forms have the same fields. A generation script can write
  `<file>.gen.json` next to its output instead, which `log` and autolog both read. The version page and Compare show the
  values, and `motionmind compare` marks what changed.
- **Chat with your agent in the Studio, without a terminal.** **Chat with agent** in the sidebar opens a panel beside
  every page that runs the **Claude Code** or **Codex** installed on this computer, with its own sign-in. It knows which
  version is open, shows what it is doing, can be stopped, and new versions appear when it is done. Prompts have **Use in
  chat** next to copy. What the agent may do is limited:
  - Claude Code may change files in the workspace and run `motionmind`, `ffprobe` and `npx hyperframes`; anything else is
    refused unless your own Claude Code rules allow it.
  - Codex works in its sandbox: it may change files in the workspace, without internet access. HyperFrames cannot run
    there, so versions are created and rendered with the Studio's buttons, or by Codex itself once you add the rule from
    the README.
  - *Read only* changes nothing with either.

  The chat is off when the Studio is started with a `--host` other computers can reach. Chats are saved
  in the workspace (`.chats/`, kept out of git) and can be reopened, continued and deleted under **History**.
  Images, video, audio, fonts, PDF and text files can be attached: paste them, drop them on the panel or press **Attach**.
  They are kept in `shared/uploads/` (also out of git), and the agent copies what a video uses into its project. For a
  video of up to 5 minutes it also gets a picture of its frames, because agents cannot watch videos.
- **Guided tour of the Studio.** Offered once on the first visit and always available as **Take the tour** in the
  sidebar: it walks through adding a version, briefing an agent, the chat, review, stages and Compare on one of your own versions,
  and leaves out what the workspace does not have yet. Arrow keys move, Esc closes; the page behind it cannot be changed.
  The tour can be read in English or Indonesian (switch on its card; it follows the browser's language at first).
  Highlight, card and page glide between steps; with reduced motion turned on they change at once.
- After a new render, an open version page plays the new video instead of the one it had already loaded.
- Narrow windows no longer scroll sideways because of hidden term definitions, and a workspace without output says so
  instead of “No versions match this filter”.
- `motionmind list --json` and `motionmind compare --json` print the registry entries for scripts and agents.
- New README, with recordings of the chat and the current Studio.

## 0.4.0

Studio usability pass, from three rounds of a heuristic review.

- Next.js 16.4.3 → 16.4.6 (security advisory; `next build`, and so `npm publish`, refused the old version).

- **Status you can see.** The sidebar shows **Autolog on / off**: `motionmind ui` and `motionmind watch` now write a
  heartbeat (`.autolog.json` in the store, removed on exit), and tracked campaigns say plainly when new renders are not
  being logged. Renders started from the Studio show elapsed time, an estimate and **Cancel render**; cancelling stops
  the whole process tree (npx, the HyperFrames CLI, its browser and ffmpeg) and leaves `video.mp4` unchanged. A
  render still running after a reload is shown and refreshed; the same version cannot render twice at once.
- **Results written for people.** Every action leads with one sentence ("Logged as staging…"), surfaces QA warnings,
  forced overwrites and renumbering, and folds the CLI output into *Technical details*. Unexpected errors no longer
  show a stack trace (it goes to the terminal). Forms that disappear on success (log, track, stop tracking) report
  in a toast, so the confirmation and its QA notes are no longer lost.
- **New version** (`/new`) starts with a choice of three plain-language options (track a folder, start a new version,
  copy in a project) and shows only that form; the CLI details sit behind "What happens exactly". Slugs are cleaned
  while typing. A version left without a name (`v1-`) becomes `v1`, or the next free number when `v1` already exists.
- **One vocabulary.** "Runs" are **versions** throughout the Studio; buttons say what they do ("Create version",
  "Log this version") with the CLI command as a hint beside them. LUFS, true peak, QA, the stages, logging, autolog,
  contact sheet and safe area have hover/focus definitions.
- **Pills mean one thing each:** lime production, blue staging, grey archived, dashed not logged; red QA fail, amber
  changes requested, violet open in HyperFrames, outlined lime OK.
- **Safer review.** Approving with open comments asks first; a verdict needs the reviewer's name ("Reviewing as");
  comments confirm briefly. Stop tracking, archiving and taking a version out of production ask once, inline.
- **Keyboard shortcuts** on a version and in Compare: Space/K play-pause, `,`/`.` one frame, J/L 5 s, C comment at
  this moment, `?` list.
- **Gallery filters live in the URL** (`?campaign=…&stage=…`) and survive reloads and the back button. KPI tiles are
  clickable: a stage tile filters the gallery to exactly the versions it counts ("No output yet" now lists them),
  Video/Images/Campaigns open their pages.
- **Copy as prompt.** A version page has *Next step with your agent*: one click copies a prompt that revises the
  version from its open review notes (in video order, with timecodes), or starts the next version from it (format from
  its aspect ratio, the notes as the changes). The campaign header copies a prompt for its next version. Prompts are
  built from the starter kits, can be previewed, and open pre-filled in the Starter kit for editing. The Starter kit
  explains why Copy is disabled, and copying falls back gracefully where the clipboard is blocked.
- README gallery, the Studio steps (5–6) and the 30-second walkthrough re-recorded on the current Studio (walkthrough
  v3: sharper 2× Studio shots, highlights Edit in HyperFrames and copy-as-prompt).
- Compare uses the same `m:ss.t` timecode as comments, labels changed rows instead of colouring them amber, and has
  A/B column headers. Missing versions and campaigns get a 404 page that names them and links to the campaign.

## 0.3.2

- Review on every version: on a run page, reviewers leave comments pinned to a video time (click the time to jump
  there), resolve them, and choose **Approve** or **Request changes**. Stored in `runs/<version>/review.json`, logged
  in `LOG.md`, and shown as a pill on the run cards. Agents read and resolve it with
  `motionmind review <brand>/<campaign> <version> [--comment … --at <s>] [--resolve <id>]`; the motionmind skill
  reads the review at Gate 3 and leaves the verdict to the user.
- Images get stages: `motionmind log <folder|image> --campaign b/c` (or the form on an image run's page) records a
  carousel, cover or thumbnail in the registry with its image count, size, aspect ratio (4:5, 1.91:1, …) and a
  SHA-256, so it moves through staging → production → archived like a video. A run folder of the campaign is logged
  in place; other folders are copied. Promoting images archives only the previous production *images* of the same
  aspect ratio, never the campaign's video. The Images page counts production and not-logged deliverables.
- Contact sheets no longer fail (and with them every `render` and `log`) on ffmpeg builds without the `drawtext`
  filter, such as Homebrew's ffmpeg 9; the sheet is made without time labels instead.
- Compare on narrow windows (≈1080 px): both players keep equal width and stay aligned; the long "suggested" hint no
  longer wraps or widens its column.
- README: a "Step by step" section with real recordings of setup, log + QA, promote, tracking, the Studio and compare,
  and a pointer to the new [motionmind-use](https://github.com/Motion-Minds/motionmind-use) workflow skill.

## 0.3.1

- Compare: picking A fills B with A's previous version in the same campaign (same aspect ratio first; the next
  version when A is the oldest), also when opened from a run's Compare button. B's list starts with those
  suggestions. Both lists group runs by campaign, newest logged first, and show each run's logged date and stage.

## 0.3.0

Security fix for [GHSA-32j6-cgpv-2pj8](https://github.com/Motion-Minds/motionmind-video/security/advisories/GHSA-32j6-cgpv-2pj8)
(reported by @dhaniarfebrin). Everyone running `motionmind ui` should update.

- Studio refuses requests whose `Host` is not loopback (DNS rebinding); POSTs must also come from the Studio's own
  origin (`Origin`, `Sec-Fetch-Site`). `motionmind ui --host <name>` adds that name to the allowlist and warns that the
  Studio has no login.
- Workspace files are untrusted: `/media` serves every file with `Content-Security-Policy: sandbox allow-scripts` and
  `nosniff`, and the design board iframe is sandboxed, so HTML/SVG never run as the Studio. Design boards can no
  longer load fonts from `/media` (system fonts or embedded fonts still work).
- Markdown (breakdown, TASTE, PROGRESS, docs) shows raw HTML as text and drops `javascript:`/`data:` links.
- `promote`/`compare` resolve a run_id first, refuse an ambiguous bare version and accept `--campaign`;
  `motionmind --version` (#3).
- The registry lock survives concurrent writers and stale locks; a corrupt `.editing.json` no longer breaks the
  Studio (#4).
- Run creation is atomic: a failed `log`/`init`/`import` leaves no folder or stale `PROGRESS.md`, run_ids no longer
  collide, versions are claimed under the registry lock (#5).
- `render` refuses production/archived runs unless `--force` (logged to `LOG.md`); `edit`/`render` validate the
  version (#6).
- Tests: zero-dependency `node:test` suite (`npm test`), run in CI (#2). Thanks @dhaniarfebrin for #2–#6.

## 0.2.0

- Windows: HyperFrames commands (`init`, `render`, `edit`, `doctor`, `setup`) run npm's `npx-cli.js` with Node instead
  of `npx`, which `execFile` cannot start on Windows (`npx.cmd`). `doctor` finds agent CLIs installed as `.cmd`
  shims; `skill install` links `.claude/skills/motionmind` with a junction (no admin rights or Developer Mode needed).
- QA is enforced: production (`log --stage production`, `promote --stage production`, Studio) requires
  −14 ±0.5 LUFS and true peak ≤ −1 dBFS when the video has audio. `--force` (Studio: a checkbox) overrides and writes
  the override to `LOG.md`. `log` and `render` print a QA warning for staging versions; the Studio flags failing runs.
- CLI, Studio, LOG.md entries and starter kits are in English. Starter kits renamed: `video-baru` → `new-video`,
  `versi-baru` → `new-version`, `revisi` → `revision` (a store's own `starter-kits/` override by the new ids). The
  image category moved from `/gambar` to `/images`.
- `log` without `--stage` records `staging`; the help, README and Studio now say so.
- `log` copies the video with a copy-on-write clone where the filesystem supports it (APFS, btrfs, XFS), so the
  store copy takes no extra disk space there.
- `music` rejects stray arguments (PowerShell splits an unquoted `0:tense,2:groove`); docs quote `--sections` and state
  that section numbers are bars, not seconds.
- Re-rendering a production run whose new render fails QA moves it back to `staging` (logged in `LOG.md`);
  `log --metric` can no longer overwrite measured loudness.
- Linux: contact-sheet labels find DejaVu/Liberation fonts on Fedora, Arch, openSUSE and Alpine too; `doctor` tells
  Linux ARM64 users to point `HYPERFRAMES_BROWSER_PATH` at a system Chromium (no headless Chrome build exists there).
  Doctor no longer fails on HyperFrames' "newer version available" notice.
- README (GitHub and npm): platform notes (Windows, Linux x64/ARM64), enforced QA, default `staging`; Studio
  screenshots and the walkthrough re-captured with the English Studio.

## 0.1.1

- npm package page gets its own shorter README (`studio/README.npm.md`); the full README stays on GitHub.
- `setup` note: the official HyperFrames skills are installed into the agents' global skill folders; skip with
  `--no-hyperframes-skill`.

## 0.1.0

First public version.

- `motionmind` agent skill: four-gate workflow, HyperFrames rules, motion, sound, QA and screen-demo references,
  `screen-kit.js` camera/cursor/highlight helpers.
- CLI: `setup`, `doctor`, `skill install`, `init`, `import`, `edit`, `render`, `log`, `promote`, `list`, `compare`,
  `track`/`untrack`/`tracked`/`watch` (autolog of HyperFrames renders and export folders), `music`, `sfx`, `migrate`.
- Studio (`motionmind ui`): runs, campaigns, run page with 4:5 safe-area overlay, compare, starter kits, docs.
- Deterministic sample-free music bed; CC0 starter SFX pack (Kenney Interface Sounds + synthesised whooshes, risers,
  impacts).
