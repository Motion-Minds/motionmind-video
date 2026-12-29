// Runs the user's own installed coding agent in the workspace, one turn at a time, for the Studio's chat panel.
// The Studio has no login, so what a turn may do is fixed here, and everything else is refused by the agent's CLI
// without asking. Credentials stay with that CLI: MotionMind never sees them.
// An agent is its arguments plus a reader that turns its output into AgentEvents; see AGENTS.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { HF_VERSION } from "./hyperframes.ts";
import { run } from "./media.ts";
import type { SignIn } from "./sign-in.ts";
import { claudeUsage, codexUsage, type TurnUsage } from "./usage.ts";
import { isFile, UserError, type Store } from "./store.ts";

export const AGENT_MODES = ["edit", "read"] as const;
/** "edit" changes files in the workspace and runs MotionMind and HyperFrames; "read" only looks and answers. */
export type AgentMode = (typeof AGENT_MODES)[number];

export const AGENT_IDS = ["claude", "codex"] as const;
export type AgentId = (typeof AGENT_IDS)[number];

export type AgentEvent =
  | { type: "session"; id: string }
  /** A new piece of a message that is still being written. */
  | { type: "delta"; text: string }
  /** The finished message; replaces the pieces before it. */
  | { type: "text"; text: string }
  | { type: "tool"; id: string; label: string }
  | { type: "tool-end"; id: string; status: "done" | "failed" | "refused" }
  | { type: "end"; error: string | null; usage?: TurnUsage };

const used = (usage: TurnUsage | null) => (usage ? { usage } : {});

const HF_MAJOR = HF_VERSION.split(".")[0];
/** Commands a turn may run besides the agent's own read-only ones. A version must be a number: npm also accepts aliases. */
const COMMANDS = ["motionmind", "ffprobe", ...["npx", "npx -y", "npx --yes"].flatMap((npx) => [`${npx} hyperframes`, `${npx} hyperframes@${HF_MAJOR}.*`])];

const BRIEF_START = `You are answering in the chat panel of MotionMind Studio, a web page that shows the versions in this workspace.
The user may not be a developer and does not see command output, so say in plain words what you did and what to look at.
Write everything, short progress notes included, in the user's language, and keep it short. They already have the Studio open, so do not tell them to start it. For video work use the motionmind skill, if it is installed.
What is recorded about each version (stage, checks, and the model, prompt, seed and cost of AI clips) is in registry.json; change it only with motionmind commands (motionmind --help).
When they ask for a new video without naming a brand or campaign, do not ask for one: reuse what fits in the workspace or pick short lowercase names yourself, and say which. A new version takes the campaign's next free number.
Whenever you name a version in an answer, above all one you just made, write it as a link the panel can open: [v2-new-hook](/r/<brand>/<campaign>/<version>).
When you stop because the user has to decide (which concept, whether the storyboard or the draft is right), end that answer with one last line of 1 to 4 short replies in the user's language, your suggestion first: [[Looks good, make it|Show me another idea]]. The panel shows them as buttons and sends the pressed one back as the user's message. Leave the line out when you are not waiting for anything.
AI clips and images come from the user's Higgsfield subscription. You cannot start one, because it spends credits: prepare it as a link that fills in the form, [Check the price](/higgsfield?model=<id>&prompt=<URL-encoded>&campaign=<brand>/<campaign>&aspect_ratio=9:16), and the user presses the button there. \`motionmind higgsfield models\` and \`motionmind higgsfield model <id>\` list ids and settings, \`motionmind higgsfield recent\` what is finished, and \`motionmind higgsfield save <job_id> --campaign <brand>/<campaign>\` keeps it as a version for free.
To import work that is finished already, use \`motionmind inspect <file|folder>…\` (changes nothing: what is there, dates, sizes, what is here already) and then \`motionmind archive <file|folder>… --campaign <brand>/<campaign>\`, with --together and a short --title when images belong together, such as a carousel. Quote paths with spaces.
It always copies, never changes the originals, and records where each file came from. Look only in what the user named or attached. A few files: pick the campaign yourself and do it. Many: first say how many there are, how much room they take and how you would group them, and let the user confirm.
Never guess how something was made (prompt, model, cost): leave it out. \`archive\` stops after a minute and says how many are left: run the same command again until none are. For many versions, link the campaign as [name](/c/<brand>/<campaign>) instead of each version.
A HyperFrames project without a render is copied with \`motionmind import <folder> <brand>/<campaign> <version>\`.
When something is refused, do not look for a way around it: say what was needed and that it can be done from a terminal.`;

const CLAUDE_BRIEF = `${BRIEF_START}
Only file changes inside this workspace, motionmind, ffprobe and npx hyperframes run without approval, and nobody can approve anything else here.
Run one plain command per call, such as \`motionmind promote <run_id> --stage archived\`: with ;, |, redirects, $variables or NAME=value added, an allowed command is refused too (HYPERFRAMES_NO_TELEMETRY is already set). One \`cd <folder> && \` in front is fine. Read files with your file tools.`;

const CODEX_BRIEF = `${BRIEF_START}
Your commands run in a sandbox that can change files in this workspace only and has no internet access, and nobody can approve more here.
HyperFrames cannot run in it, but the user may have allowed \`motionmind\` and \`npx hyperframes@<pinned version>\` to run outside it.
So try those, each as one plain command per call: with ;, |, redirects or $variables added they stay in the sandbox.
If one fails on the network or the sandbox, do not retry:
ask the user to create the version with [Start empty](/new?mode=create), or to press **Render** on the version's page, and carry on after that.`;

/** Arguments for one Claude Code turn; the message goes in on stdin, so its length and quoting do not matter. */
export function claudeArgs(o: { mode: AgentMode; session?: string | null }): string[] {
  return [
    "-p",
    ...["--output-format", "stream-json", "--verbose", "--include-partial-messages"],
    // Nobody can answer a prompt here: whatever would ask is refused.
    ...["--permission-prompts", "none", "--strict-mcp-config"],
    ...(o.mode === "edit"
      ? ["--permission-mode", "acceptEdits", "--allowedTools", COMMANDS.map((c) => `Bash(${c}${c.endsWith("*") ? "" : " *"})`).join(",")]
      : ["--permission-mode", "dontAsk", "--tools", "Read,Glob,Grep,Skill"]),
    ...["--append-system-prompt", CLAUDE_BRIEF],
    ...(o.session ? ["--resume", o.session] : []),
  ];
}

/**
 * Arguments for one Codex turn. Codex limits by sandbox instead of by command: writing only in the workspace, no internet.
 * The user's config is left out because its MCP servers would run outside the sandbox. Their command rules, which can
 * let a command out of the sandbox, count when changes are allowed and never in read-only.
 */
export function codexArgs(o: { mode: AgentMode; session?: string | null; images?: string[] }): string[] {
  const images = (o.images ?? []).map((f) => `--image=${f}`);
  return [
    ...["exec", "--json", "--skip-git-repo-check", "--ignore-user-config"],
    ...["-c", 'approval_policy="never"', "-c", 'web_search="disabled"'],
    ...(o.mode === "edit" ? ["--sandbox", "workspace-write"] : ["--sandbox", "read-only", "--ignore-rules"]),
    // Before `resume`: a resumed session would otherwise keep the limits it started with.
    ...(o.session ? ["resume", ...images, o.session] : images),
    "-",
  ];
}

/** Full path of a program on PATH, or null. On Windows only a real .exe: npm's .cmd shims would need a shell. */
export function findProgram(name: string, searchPath = process.env.PATH ?? ""): string | null {
  const file = process.platform === "win32" ? `${name}.exe` : name;
  for (const dir of searchPath.split(path.delimiter).filter(Boolean)) {
    const abs = path.join(dir, file);
    try {
      if (isFile(abs)) return fs.accessSync(abs, fs.constants.X_OK), abs;
    } catch {
      /* not executable: keep looking */
    }
  }
  return null;
}

/** Whoever can reach the Studio could use the chat, so it is off beyond this computer. */
export const chatExposed = () => (process.env.MOTIONMIND_ALLOWED_HOSTS ?? "").split(",").some(Boolean);

/** Agents installed on this computer. */
export const installedAgents = (): { id: AgentId; label: string }[] =>
  AGENT_IDS.filter((id) => findProgram(AGENTS[id].program)).map((id) => ({ id, label: AGENTS[id].label }));

/** Ask the agent's own CLI whether somebody is signed in. */
export async function signInState(id: AgentId): Promise<SignIn> {
  const program = findProgram(AGENTS[id].program);
  if (!program) return "unknown";
  const args = id === "claude" ? ["auth", "status"] : ["login", "status"];
  // Both exit with an error when signed out. The answer can hold the account's email address, so it goes no further than here.
  const output = await run(program, args, { timeout: 15_000 }).then(
    (r) => `${r.stdout}${r.stderr}`,
    (e) => `${e.stdout ?? ""}${e.stderr ?? ""}`,
  );
  const [signedOut, signedIn] = id === "claude" ? [/"loggedIn":\s*false/, /"loggedIn":\s*true/] : [/not logged in/i, /^logged in/im];
  return signedOut.test(output) ? "out" : signedIn.test(output) ? "in" : "unknown";
}

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === "object" ? (v as Json) : {});
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const short = (s: string, max = 90) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

/** One line on what a tool call does, in words rather than tool names where possible. */
export function toolLabel(name: string, input: Json, root: string): string {
  const file = str(input.file_path) || str(input.path);
  const where = file ? path.relative(root, file) || "." : "";
  // On Windows a file on another drive has no relative path: path.relative returns it whole.
  const shown = where.startsWith("..") || path.isAbsolute(where) ? file : where.split(path.sep).join("/");
  if (name === "Bash") {
    // Agents write out the workspace's full path, which would push the command itself out of sight.
    // On Windows they write it with either slash.
    let command = str(input.command).split("\n")[0];
    for (const dir of new Set([root, root.split(path.sep).join("/")])) {
      command = command.replaceAll(`${dir}/`, "").replaceAll(`${dir}${path.sep}`, "").replaceAll(dir, ".");
    }
    return short(`Run ${command.replace(/^cd \S+ && /, "")}`);
  }
  if (name === "Read") return short(`Read ${shown}`);
  if (name === "Write") return short(`Write ${shown}`);
  if (name === "Edit" || name === "NotebookEdit") return short(`Edit ${shown}`);
  if (name === "Glob" || name === "Grep") return short(`Search for ${str(input.pattern)}`);
  if (name === "Skill") return short(`Use the ${str(input.skill)} skill`);
  if (name === "TodoWrite") return "Update its task list";
  return short([name, str(input.description)].filter(Boolean).join(": "));
}

/** Reads Claude Code's stream-json messages, one parsed line at a time. Unknown messages are ignored. */
export function claudeReader(root: string): (message: unknown) => AgentEvent[] {
  const refused = new Set<string>();
  return (message) => {
    const m = obj(message);
    // Messages of a subagent: its own call is already shown.
    if (m.parent_tool_use_id) return [];
    if (m.type === "system") {
      if (m.subtype === "init") return [{ type: "session", id: str(m.session_id) }];
      if (m.subtype === "permission_denied") refused.add(str(m.tool_use_id));
      return [];
    }
    if (m.type === "stream_event") {
      const delta = obj(obj(m.event).delta);
      return delta.type === "text_delta" && delta.text ? [{ type: "delta", text: str(delta.text) }] : [];
    }
    if (m.type === "assistant" || m.type === "user") {
      const content = obj(m.message).content;
      return (Array.isArray(content) ? content : []).flatMap((part): AgentEvent[] => {
        const c = obj(part);
        if (m.type === "assistant" && c.type === "text" && str(c.text).trim()) return [{ type: "text", text: str(c.text) }];
        if (m.type === "assistant" && c.type === "tool_use") return [{ type: "tool", id: str(c.id), label: toolLabel(str(c.name), obj(c.input), root) }];
        if (m.type === "user" && c.type === "tool_result") {
          const id = str(c.tool_use_id);
          return [{ type: "tool-end", id, status: refused.has(id) ? "refused" : c.is_error ? "failed" : "done" }];
        }
        return [];
      });
    }
    // A failed sign-in or a used-up limit still says subtype "success", so only is_error counts.
    if (m.type === "result") return [{ type: "end", error: m.is_error ? str(m.result) || str(Array.isArray(m.errors) ? m.errors[0] : "") || "Claude Code stopped before it finished." : null, ...used(claudeUsage(m)) }];
    return [];
  };
}

/** The command inside `/bin/zsh -lc '…'`, which is how Codex runs everything. */
const unwrap = (command: string) => /^\S*sh -l?c (['"])([\s\S]*)\1$/.exec(command)?.[2] ?? command.replace(/^\S*sh -l?c /, "");

/** Reads the events of `codex exec --json`. Messages arrive whole; unknown items are ignored. */
export function codexReader(root: string): (message: unknown) => AgentEvent[] {
  const label = (item: Json): string | null => {
    if (item.type === "command_execution") return toolLabel("Bash", { command: unwrap(str(item.command)) }, root);
    if (item.type === "file_change") {
      const files = (Array.isArray(item.changes) ? item.changes : []).map((c) => str(obj(c).path)).filter(Boolean);
      return files.length ? short(`${toolLabel("Edit", { file_path: files[0] }, root)}${files.length > 1 ? ` and ${files.length - 1} more` : ""}`) : "Edit files";
    }
    return null;
  };
  const started = new Set<string>();
  return (message) => {
    const m = obj(message);
    const item = obj(m.item);
    const id = str(item.id);
    if (m.type === "thread.started") return [{ type: "session", id: str(m.thread_id) }];
    if (m.type === "item.started" || m.type === "item.completed") {
      if (item.type === "agent_message") return m.type === "item.completed" && str(item.text).trim() ? [{ type: "text", text: str(item.text) }] : [];
      const text = label(item);
      if (!text) return [];
      const start: AgentEvent[] = started.has(id) ? [] : [{ type: "tool", id, label: text }];
      started.add(id);
      if (m.type === "item.started") return start;
      const denied = item.status === "declined" || /denied by sandbox/i.test(str(item.aggregated_output)) || (item.status === "failed" && item.exit_code === null);
      return [...start, { type: "tool-end", id, status: denied ? "refused" : item.status === "failed" ? "failed" : "done" }];
    }
    if (m.type === "turn.completed") return [{ type: "end", error: null, ...used(codexUsage(m)) }];
    // A plain "error" may be a retry that still succeeds; the turn's own failure is what counts.
    if (m.type === "turn.failed") return [{ type: "end", error: str(obj(m.error).message) || "Codex stopped before it finished." }];
    return [];
  };
}

interface Agent {
  label: string;
  program: string;
  args: (o: { mode: AgentMode; session?: string | null; images?: string[] }) => string[];
  reader: (root: string) => (message: unknown) => AgentEvent[];
  /** What goes in on stdin. */
  input: (message: string, session?: string | null) => string;
  env?: Record<string, string>;
}

const AGENTS: Record<AgentId, Agent> = {
  claude: { label: "Claude Code", program: "claude", args: claudeArgs, reader: claudeReader, input: (message) => message },
  // Codex has no flag for extra instructions, so they open the conversation.
  codex: {
    label: "Codex",
    program: "codex",
    args: codexArgs,
    reader: codexReader,
    input: (message, session) => (session ? message : `${CODEX_BRIEF}\n\nThe user's first message:\n\n${message}`),
    // Without internet npx cannot succeed later either: fail at once instead of retrying for over a minute.
    env: { npm_config_fetch_retries: "0" },
  },
};

/** The agent gets the user's environment, minus what belongs to this server or to a Claude session that started it. */
function agentEnv(store: Store): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, MOTIONMIND_STORE: store.root, HYPERFRAMES_NO_TELEMETRY: "1", HYPERFRAMES_SKIP_SKILLS: "1" };
  const drop = ["NODE_ENV", "PORT", "MOTIONMIND_PACKAGE_DIR", "CLAUDECODE", "CLAUDE_CODE_ENTRYPOINT", "CLAUDE_CODE_SIMPLE", "CLAUDE_CODE_SESSION_ID", "CLAUDE_CODE_CHILD_SESSION", "CLAUDE_CODE_HOST_SESSION_ID", "CLAUDE_CODE_MESSAGING_SOCKET", "CLAUDE_CODE_MESSAGING_TOKEN"];
  for (const name of drop) delete env[name];
  return env;
}

export interface TurnOptions {
  agent: AgentId;
  message: string;
  mode: AgentMode;
  /** Continue this conversation; it starts a new one when left out. */
  session?: string | null;
  /** Pictures to show the agent, for one that cannot open them by itself (Codex). */
  images?: string[];
  signal: AbortSignal;
  onEvent: (event: AgentEvent) => void;
}

/** Run one turn; resolves when the agent is done. `onEvent` always gets exactly one "end", unless the turn was stopped. */
export function runTurn(store: Store, o: TurnOptions): Promise<void> {
  const agent = AGENTS[o.agent];
  if (chatExposed()) throw new UserError("The chat is off because this Studio can be reached from other computers (--host).");
  const program = findProgram(agent.program);
  if (!program) throw new UserError(`${agent.label} is not installed, or not on the PATH of the terminal that started the Studio.`);

  return new Promise((resolve) => {
    // Its own process group, like a render: stopping must also stop what the agent started (a render, its browser).
    const group = process.platform !== "win32";
    const child = spawn(/* turbopackIgnore: true */ program, agent.args(o), { cwd: store.root, env: { ...agentEnv(store), ...agent.env }, detached: group, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
    const read = agent.reader(fs.realpathSync(store.root));
    let ended = false;
    let stderr = "";
    const emit = (event: AgentEvent) => {
      if (ended || o.signal.aborted) return;
      ended = event.type === "end";
      o.onEvent(event);
    };
    const kill = () => {
      try {
        if (child.pid) process.kill(group ? -child.pid : child.pid, "SIGTERM");
      } catch {
        /* already exited */
      }
    };
    if (o.signal.aborted) kill();
    o.signal.addEventListener("abort", kill, { once: true });
    process.on("exit", kill);

    readline.createInterface({ input: child.stdout }).on("line", (line) => {
      let message: unknown;
      try {
        message = JSON.parse(line);
      } catch {
        return; // a warning printed between the messages
      }
      for (const event of read(message)) emit(event);
    });
    child.stderr.on("data", (b: Buffer) => (stderr = (stderr + b.toString("utf8")).slice(-2000)));
    const done = (error: string) => {
      o.signal.removeEventListener("abort", kill);
      process.off("exit", kill);
      emit({ type: "end", error });
      resolve();
    };
    child.on("error", (err) => done(err.message));
    child.on("close", () => done(stderr.trim() || `${agent.label} stopped before it finished.`));
    child.stdin.on("error", () => {}); // it exited before reading; "close" reports why
    child.stdin.end(agent.input(o.message, o.session));
  });
}
