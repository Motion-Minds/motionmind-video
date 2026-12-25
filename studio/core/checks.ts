// What this computer needs to make a video: `motionmind doctor` prints it, the Studio's home page lists what is missing.
import os from "node:os";
import path from "node:path";
import { installedAgents, signInState } from "./agent.ts";
import * as hf from "./hyperframes.ts";
import { onPath, run } from "./media.ts";
import { LOGIN } from "./sign-in.ts";
import { isFile, Store, STORE_MARKER } from "./store.ts";

/** Name of the bundled skill and of its folder. */
export const SKILL = "motionmind";

export interface Check {
  id: "node" | "ffmpeg" | "ffprobe" | "hyperframes" | "chrome" | "render" | "workspace" | "skill" | "agent" | "signin";
  name: string;
  ok: boolean;
  detail: string;
  required: boolean;
  /** The one command that fixes it, when there is one that works on this computer. */
  fix?: string;
}

/** First output line of a version command, or null when it cannot run. */
async function firstLine(res: Promise<{ stdout: string | Buffer; stderr: string | Buffer }>): Promise<string | null> {
  try {
    const { stdout, stderr } = await res;
    return `${stdout}${stderr}`.trim().split("\n")[0] ?? "";
  } catch {
    return null;
  }
}

const versionCheck = () => ({ timeout: 120_000, env: hf.env() });

function ffmpegInstall(): string | undefined {
  if (process.platform === "win32") return "winget install ffmpeg";
  if (process.platform === "darwin") return onPath("brew") ? "brew install ffmpeg" : undefined;
  return onPath("apt") ? "sudo apt install ffmpeg" : onPath("pacman") ? "sudo pacman -S ffmpeg" : undefined;
}

/** What is installed on this computer, without network: `doctor` prints it, the Studio shows what is missing. */
export async function computerChecks(store: Store): Promise<Check[]> {
  const nodeMajor = Number(process.versions.node.split(".")[0]);
  const fix = ffmpegInstall();
  const binary = async (bin: "ffmpeg" | "ffprobe"): Promise<Check> => {
    const v = await firstLine(run(bin, ["-version"], versionCheck()));
    return { id: bin, name: bin, ok: v !== null, detail: v ?? `not found on PATH → ${fix ?? "https://ffmpeg.org/download.html"}`, required: true, fix };
  };
  const marker = isFile(store.path(STORE_MARKER));
  const skillHere = isFile(store.path(".agents", "skills", SKILL, "SKILL.md"));
  const skillHome = [".agents", ".claude"].some((d) => isFile(path.join(os.homedir(), d, "skills", SKILL, "SKILL.md")));
  const agents = ["claude", "codex", "gemini", "opencode"].filter(onPath);
  const chat = installedAgents();
  const [ffmpeg, ffprobe, states] = await Promise.all([binary("ffmpeg"), binary("ffprobe"), Promise.all(chat.map((a) => signInState(a.id)))]);
  // One signed-in agent is enough, and so is one the Studio cannot ask (gemini, opencode).
  const allOut = chat.length > 0 && chat.length === agents.length && states.every((s) => s === "out");
  const login = chat[0] && LOGIN[chat[0].id];
  const said = chat.map((a, n) => `${a.id} ${{ in: "yes", out: `no → ${LOGIN[a.id]}`, unknown: "cannot tell" }[states[n]]}`).join(", ");
  return [
    { id: "node", name: "Node.js ≥ 22", ok: nodeMajor >= 22, detail: process.version, required: true },
    ffmpeg,
    ffprobe,
    { id: "workspace", name: "Workspace", ok: marker, detail: marker ? store.root : `no ${STORE_MARKER} here or above → motionmind setup <folder>`, required: false },
    // --global: the command then works from whatever folder the terminal is in.
    { id: "skill", name: "motionmind skill", ok: skillHere || skillHome, detail: skillHere ? "workspace" : skillHome ? "global (~)" : "not installed → motionmind skill install", required: false, fix: "motionmind skill install --global" },
    { id: "agent", name: "AI agent CLI", ok: agents.length > 0, detail: agents.length ? agents.join(", ") : "no claude/codex/gemini/opencode on PATH", required: false },
    ...(chat.length ? [{ id: "signin" as const, name: "Agent signed in", ok: !allOut, detail: said, required: false, fix: login }] : []),
  ];
}

/** Whether HyperFrames can render here. The first run downloads HyperFrames itself through npx. */
export async function renderChecks(cwd: string): Promise<Check[]> {
  const version = await firstLine(hf.runNpx(["-y", `hyperframes@${hf.HF_VERSION}`, "--version"], versionCheck()));
  const found: Check = { id: "hyperframes", name: `HyperFrames ${hf.HF_VERSION}`, ok: version !== null, detail: version ?? "npx could not fetch hyperframes (check network/npm)", required: true };
  if (version === null) return [found];
  // HyperFrames' own doctor also lists optional extras (local TTS/music models, Docker) and a newer-version notice
  // (the pin is deliberate); only the render path matters here. Chrome gets its own line, and ffmpeg has one already.
  const res = await hf.npx(cwd, ["doctor"], 180_000);
  const failing = res.output.split("\n").filter((l) => /✗/.test(l) && !/optional|Docker|✗\s*(Version\b.*available|Chrome\b|FFmpeg\b|FFprobe\b)/i.test(l)).map((l) => l.replace(/\s+/g, " ").trim());
  const chrome = /✓ Chrome/.test(res.output);
  // Chrome Headless Shell has no Linux ARM64 build; HyperFrames then needs a system Chromium.
  const arm = process.platform === "linux" && process.arch === "arm64";
  const fix = arm ? undefined : `npx -y hyperframes@${hf.HF_VERSION} browser ensure`;
  const noChrome = arm
    ? "not found → Linux ARM64: install Chromium (apt install chromium) and export HYPERFRAMES_BROWSER_PATH=$(command -v chromium)"
    : `not installed; the first render downloads it, or now: ${fix}`;
  return [
    found,
    { id: "chrome", name: "Chrome for rendering", ok: chrome, detail: chrome ? "ok" : noChrome, required: arm, fix },
    { id: "render", name: "Render (HyperFrames doctor)", ok: !failing.length, detail: failing.join(" · ") || "ok", required: true },
  ];
}

export async function doctor(cwd = process.cwd()): Promise<{ lines: string[]; ok: boolean }> {
  const checks = (await Promise.all([computerChecks(new Store()), renderChecks(cwd)])).flat();
  const lines = checks.map((c) => `${c.ok ? "✓" : c.required ? "✗" : "!"} ${c.name.padEnd(34)} ${c.detail}`);
  return { lines, ok: checks.every((c) => c.ok || !c.required) };
}
