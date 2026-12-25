// What the home page says when something needed to make a video is missing. The checks are the ones `motionmind doctor` prints.
import type { Check } from "../core/checks.ts";

export interface Need {
  id: Check["id"];
  title: string;
  why: string;
  command?: string;
  links?: { label: string; href: string }[];
}

const FFMPEG = { title: "Install ffmpeg", why: "It turns the frames into a video file and measures the sound.", links: [{ label: "Download ffmpeg", href: "https://ffmpeg.org/download.html" }] };
/** In the order they are listed. */
const TEXT: Partial<Record<Check["id"], Omit<Need, "id" | "command">>> = {
  ffmpeg: FFMPEG,
  ffprobe: FFMPEG,
  hyperframes: { title: "Connect to the internet once", why: "HyperFrames, which draws the video, could not be downloaded from npm." },
  chrome: { title: "Get the browser that draws the video", why: "The first render downloads it by itself; doing it now saves that wait." },
  render: { title: "HyperFrames reports a problem", why: "" },
  agent: {
    title: "Install an agent",
    why: "Claude Code or Codex makes the video you ask for. Without one you can still copy the prompts.",
    links: [
      { label: "Install Claude Code", href: "https://code.claude.com/docs/en/setup" },
      { label: "Install Codex", href: "https://developers.openai.com/codex/cli" },
    ],
  },
  signin: { title: "Sign in to your agent", why: "It is installed, but nobody is signed in." },
  skill: { title: "Teach your agent MotionMind", why: "The motionmind skill tells it how videos are planned, made and checked here." },
};

/** The failed checks in words, what stops a video first. `chat: false`: this Studio has no chat, so its agent does not matter. */
export function needs(checks: Check[], { chat = true } = {}): Need[] {
  const list: Need[] = [];
  const order = Object.keys(TEXT);
  for (const c of [...checks].sort((a, b) => Number(b.required) - Number(a.required) || order.indexOf(a.id) - order.indexOf(b.id))) {
    const text = TEXT[c.id];
    if (c.ok || !text || (!chat && (c.id === "agent" || c.id === "signin"))) continue;
    if (list.some((n) => n.title === text.title)) continue; // ffprobe comes with ffmpeg
    // Without a command or a page to go to, the check's own words say what to do.
    const why = c.fix || text.links || c.id === "hyperframes" ? text.why : c.detail;
    list.push({ id: c.id, title: text.title, why, ...(c.fix ? { command: c.fix } : text.links && { links: text.links }) });
  }
  return list;
}
