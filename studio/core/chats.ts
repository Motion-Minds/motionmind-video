// Conversations from the Studio's chat panel, one JSON file each in the store's .chats/. They can hold anything the user
// typed, so the folder keeps itself out of git and /media does not serve it. The files sit in the workspace, where an agent
// can write, so what is read back is checked before it is used.
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import { AGENT_IDS, type AgentId } from "./agent.ts";
import { isUploadName } from "./uploads.ts";
import type { TurnUsage } from "./usage.ts";
import { UserError, writeAtomic, type Store } from "./store.ts";

export const ITEM_KINDS = ["user", "agent", "tool", "error", "note"] as const;

export interface ChatItem {
  id: number;
  kind: (typeof ITEM_KINDS)[number];
  text: string;
  /** Tools only. */
  status?: "running" | "done" | "failed" | "refused";
  /** The user's only: names in shared/uploads/. */
  files?: string[];
  /** On the last answer to a message: what that message used. */
  usage?: TurnUsage;
}

export interface SavedChat {
  id: string;
  agent: AgentId;
  /** The agent's own id for the conversation, to continue it; null when it has none any more. */
  session: string | null;
  title: string;
  created_at: string;
  updated_at: string;
  items: ChatItem[];
}

export type ChatSummary = Omit<SavedChat, "items" | "session">;

const CHATS = ".chats";
const CHAT_ID = /^\d{8}-\d{6}-[0-9a-f]{6}$/;
/** Both agents use UUIDs. It becomes a command-line argument, so nothing else gets through. */
const SESSION = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const LISTED = 200;

export const newChatId = (now = new Date()) => `${now.toISOString().slice(0, 19).replace(/[-:]/g, "").replace("T", "-")}-${randomBytes(3).toString("hex")}`;

/** First line of the first message. */
export function chatTitle(text: string): string {
  const line = text.trim().split("\n")[0].trim();
  return line.length > 80 ? `${line.slice(0, 79)}…` : line;
}

function fileOf(store: Store, id: string): string {
  if (!CHAT_ID.test(id)) throw new UserError("Unknown chat.");
  return store.path(CHATS, `${id}.json`);
}

export function saveChat(store: Store, chat: SavedChat) {
  const file = fileOf(store, chat.id);
  const ignore = store.path(CHATS, ".gitignore");
  if (!fs.existsSync(ignore)) {
    fs.mkdirSync(store.path(CHATS), { recursive: true, mode: 0o700 });
    fs.writeFileSync(ignore, "*\n");
  }
  writeAtomic(file, `${JSON.stringify(chat, null, 1)}\n`);
}

function usageOf(u: TurnUsage | undefined): { usage?: TurnUsage } {
  if (!u || ![u.input, u.cached, u.output].every(Number.isFinite)) return {};
  return { usage: { model: typeof u.model === "string" ? u.model : null, input: u.input, cached: u.cached, output: u.output, cost_usd: Number.isFinite(u.cost_usd) ? u.cost_usd : null } };
}

function parse(id: string, text: string): SavedChat | null {
  let c: Partial<SavedChat> | null;
  try {
    c = JSON.parse(text) as Partial<SavedChat> | null;
  } catch {
    return null;
  }
  const agent = AGENT_IDS.find((a) => a === c?.agent);
  if (!c || !agent || !Array.isArray(c.items)) return null;
  const items = c.items
    .filter((i) => i && ITEM_KINDS.includes(i.kind) && typeof i.text === "string")
    // The Studio was stopped in the middle of it.
    .map((i, n): ChatItem => ({ id: n + 1, kind: i.kind, text: i.text, ...(i.kind === "tool" ? { status: i.status === "running" ? "failed" : i.status } : {}), ...(i.kind === "user" && Array.isArray(i.files) ? { files: i.files.filter(isUploadName) } : {}), ...(i.kind === "agent" ? usageOf(i.usage) : {}) }));
  const date = (v: unknown) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? v : new Date(0).toISOString());
  return {
    id,
    agent,
    session: typeof c.session === "string" && SESSION.test(c.session) ? c.session : null,
    title: chatTitle(String(c.title ?? "")) || "Untitled chat",
    created_at: date(c.created_at),
    updated_at: date(c.updated_at),
    items,
  };
}

export function readChat(store: Store, id: string): SavedChat {
  const file = fileOf(store, id);
  const chat = fs.existsSync(file) ? parse(id, fs.readFileSync(file, "utf8")) : null;
  if (!chat) throw new UserError("That chat is gone or its file is damaged.");
  return chat;
}

/** Newest first; files that cannot be read as a chat are left out. */
export function listChats(store: Store): ChatSummary[] {
  let names: string[];
  try {
    names = fs.readdirSync(store.path(CHATS));
  } catch {
    return []; // nothing saved yet
  }
  return names
    .filter((n) => n.endsWith(".json") && CHAT_ID.test(n.slice(0, -5)))
    .flatMap((n) => {
      try {
        const { items: _items, session: _session, ...summary } = readChat(store, n.slice(0, -5));
        return [summary];
      } catch {
        return [];
      }
    })
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    .slice(0, LISTED);
}

export function deleteChat(store: Store, id: string) {
  fs.rmSync(fileOf(store, id), { force: true });
}
