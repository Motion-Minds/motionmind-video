// The Studio's one open conversation with an agent. It lives in the server, so it survives page changes and reloads, and is
// saved in the store (core/chats.ts) as it goes, so it can be reopened after a restart. On globalThis for the same reason as
// lib/renders.ts. Relative imports: covered by unit tests.
import { AGENT_IDS, AGENT_MODES, runTurn, type AgentEvent, type AgentId } from "../core/agent.ts";
import { chatTitle, deleteChat, newChatId, readChat, saveChat, type ChatItem } from "../core/chats.ts";
import { checkUploads, describeUploads, viewable } from "../core/uploads.ts";
import { addTurn, madeSince, outputs, type TurnUsage } from "../core/usage.ts";
import { SLUG, UserError, VERSION, type Store } from "../core/store.ts";
import { pendingReplies } from "./answers.ts";
import { askedProject } from "./prompts.ts";

export type { ChatItem };

export interface ChatState {
  /** Null until the first message. */
  id: string | null;
  items: ChatItem[];
  /** Epoch ms the current turn started, or null when the agent is waiting for a message. */
  since: number | null;
  /** Who this conversation is with; null until the first message. */
  agent: AgentId | null;
}

/** Sent to open panels: everything at first, then the item that changed or the new `since` (with the agent). */
export type ChatUpdate = ChatState | { item: ChatItem } | Omit<ChatState, "items">;

interface Chat extends ChatState {
  session: string | null;
  createdAt: string;
  controller: AbortController | null;
  listeners: Set<(update: ChatUpdate) => void>;
}

const g = globalThis as { __motionmindChat?: Chat };
const empty = (): Omit<Chat, "listeners"> => ({ id: null, items: [], since: null, agent: null, session: null, createdAt: "", controller: null });
const chat: Chat = (g.__motionmindChat ??= { ...empty(), listeners: new Set() });

const MAX_MESSAGE = 50_000;

const send = (update: ChatUpdate) => chat.listeners.forEach((l) => l(update));

function put(item: Omit<ChatItem, "id"> & { id?: number }): ChatItem {
  const saved: ChatItem = { ...item, id: item.id ?? (chat.items.at(-1)?.id ?? 0) + 1 };
  const at = chat.items.findIndex((i) => i.id === saved.id);
  if (at < 0) chat.items.push(saved);
  else chat.items[at] = saved;
  send({ item: saved });
  return saved;
}

function setSince(since: number | null) {
  chat.since = since;
  send({ id: chat.id, since, agent: chat.agent });
}

/** Keep the conversation on disk. A failure is said once and does not stop the agent. */
function save(store: Store) {
  if (!chat.id || !chat.agent) return;
  const asked = chat.items.find((i) => i.kind === "user");
  const first = asked?.text || asked?.files?.join(", ") || "";
  try {
    saveChat(store, { id: chat.id, agent: chat.agent, session: chat.session, title: chatTitle(first), created_at: chat.createdAt, updated_at: new Date().toISOString(), items: chat.items });
  } catch (err) {
    const text = `This chat is not being saved: ${(err as Error).message}`;
    if (!chat.items.some((i) => i.text === text)) put({ kind: "error", text });
  }
}

/** What the agents' CLIs say when they have deleted a conversation, or it was made on another computer. */
const SESSION_GONE = /no (conversation|rollout) found/i;
const MAX_TRANSCRIPT = 20_000;

/** What was said so far (the end of it, when long), for an agent that does not have the conversation any more. */
function transcript(store: Store, items: ChatItem[]): string {
  const said = items.filter((i) => i.kind === "user" || i.kind === "agent").map((i) => `${i.kind === "user" ? "User" : "You"}: ${[i.text, describeUploads(store, i.files ?? [])].filter(Boolean).join("\n")}`);
  return said.length ? `This conversation continues an earlier one:\n\n${said.join("\n\n").slice(-MAX_TRANSCRIPT)}\n\nThe user's new message:` : "";
}

/** What the user has open, so "this version" in a message means something. Only well-formed names get through. */
export function pageContext(pathname: string): string | null {
  const [page, brand, campaign, version] = pathname.split("/").filter(Boolean);
  if (!SLUG.test(brand ?? "") || !SLUG.test(campaign ?? "")) return null;
  if (page === "c") return `campaign ${brand}/${campaign} (projects/${brand}/${campaign}/)`;
  if (page === "r" && VERSION.test(version ?? "")) return `version ${version} of ${brand}/${campaign} (projects/${brand}/${campaign}/runs/${version}/)`;
  return null;
}

export const chatRunning = () => chat.since !== null;

/** The agent stopped for a decision; its small button stays until the user answers. */
export const chatWaiting = () => !chatRunning() && pendingReplies(chat.items).length > 0;

const state = (): ChatState => ({ id: chat.id, items: chat.items, since: chat.since, agent: chat.agent });

/** Current state at once, then every change; returns the unsubscribe function. */
export function subscribe(listener: (update: ChatUpdate) => void): () => void {
  listener(state());
  chat.listeners.add(listener);
  return () => chat.listeners.delete(listener);
}

/**
 * Start a turn; returns once it is running. The promise it returns inside `finished` settles when the turn is over.
 * `fresh` starts a new conversation with this message; the one before stays in the history.
 */
export function sendMessage(store: Store, o: { text: unknown; mode: unknown; agent: unknown; page?: unknown; files?: unknown; fresh?: unknown }): { finished: Promise<void> } {
  const text = typeof o.text === "string" ? o.text.trim() : "";
  const mode = AGENT_MODES.find((m) => m === o.mode);
  const agent = AGENT_IDS.find((a) => a === o.agent);
  const files = checkUploads(store, o.files);
  const fresh = o.fresh === true;
  if ((!text && !files.length) || !mode || !agent) throw new UserError("Write a message first.");
  if (text.length > MAX_MESSAGE) throw new UserError(`That message is too long (${MAX_MESSAGE.toLocaleString("en")} characters at most).`);
  if (chatRunning()) throw new UserError("The agent is still working on your last message.");

  // Another agent would know nothing of what was said so far.
  if (!fresh && chat.agent && chat.agent !== agent) throw new UserError("Start a new chat to switch to another agent.");

  const context = pageContext(String(o.page ?? ""));
  const message = [text, describeUploads(store, files), context && `[Open in the Studio: ${context}]`].filter(Boolean).join("\n\n");
  const images = viewable(store, files);
  const earlier = fresh ? "" : transcript(store, chat.items);
  const controller = new AbortController();
  const tools = new Map<string, ChatItem>();
  let writing: ChatItem | null = null;
  let answer: ChatItem | null = null;
  const before = outputs(store);
  const [, open, version] = /^\/[cr]\/([^/]+\/[^/]+)(?:\/([^/]+))?/.exec(context ? String(o.page) : "") ?? [];
  const asked = askedProject(text);
  const project = asked ?? open ?? null;
  /** Write down what the message used, for the version it made or was about. Never in the way of the conversation. */
  const count = (usage: TurnUsage, resumed: boolean) => {
    try {
      const made = madeSince(store, before);
      const own = addTurn(store, { agent, chat: chat.id ?? "", session: chat.session, resumed, versions: made.length || !version || project !== open ? made : [`${open}/${version}`], project, usage });
      if (own && answer) put({ ...answer, usage: own });
    } catch (err) {
      console.error("The tokens of this message were not written down:", err);
    }
  };
  let lost = false;
  const start = (session: string | null) =>
    runTurn(store, {
      agent,
      message: !session && earlier ? `${earlier}\n\n${message}` : message,
      mode,
      session,
      images,
      signal: controller.signal,
      onEvent: (e: AgentEvent) => {
        if (e.type === "delta") return void (writing = put({ kind: "agent", id: writing?.id, text: (writing?.text ?? "") + e.text }));
        if (e.type === "session") chat.session = e.id;
        else if (e.type === "text") writing = ((answer = put({ kind: "agent", id: writing?.id, text: e.text })), null);
        else if (e.type === "tool") {
          writing = null;
          tools.set(e.id, put({ kind: "tool", text: e.label, status: "running" }));
        } else if (e.type === "tool-end") {
          const item = tools.get(e.id);
          if (item) tools.set(e.id, put({ ...item, status: e.status }));
        } else if (e.usage) count(e.usage, session !== null);
        if (e.type !== "end") return void save(store);
        if (e.error && session && SESSION_GONE.test(e.error)) lost = true;
        else if (e.error) put({ kind: "error", text: e.error });
        save(store);
      },
    });

  // May throw (not installed, reachable from the network): before anything is shown as sent.
  const turn = start(fresh ? null : chat.session);
  if (fresh) newChat();
  chat.controller = controller;
  chat.agent = agent;
  if (!chat.id) Object.assign(chat, { id: newChatId(), createdAt: new Date().toISOString() });
  put({ kind: "user", text, ...(files.length ? { files } : {}) });
  save(store);
  setSince(Date.now());
  const finished = turn
    .then(() => {
      if (!lost || controller.signal.aborted) return;
      chat.session = null;
      put({ kind: "note", text: "The agent no longer had this conversation, so it was given the earlier messages to continue from." });
      return start(null);
    })
    .then(() => {
      // Another conversation may have been opened since.
      if (chat.controller !== controller) return;
      for (const t of tools.values()) if (t.status === "running") put({ ...t, status: "failed" });
      if (controller.signal.aborted) put({ kind: "note", text: "Stopped. Files it had already changed stay changed." });
      chat.controller = null;
      save(store);
      setSince(null);
    });
  return { finished };
}

export function stopTurn() {
  chat.controller?.abort();
}

/** Put the conversation away (stopping a running turn); the next message starts a new one. It stays in the history. */
export function newChat() {
  stopTurn();
  Object.assign(chat, empty());
  send(state());
}

/** Continue a saved conversation. */
export function openChat(store: Store, id: unknown) {
  if (chatRunning()) throw new UserError("The agent is still working. Stop it first, or wait until it is done.");
  const saved = readChat(store, String(id));
  Object.assign(chat, { ...empty(), id: saved.id, agent: saved.agent, session: saved.session, createdAt: saved.created_at, items: saved.items });
  send(state());
}

export function removeChat(store: Store, id: unknown) {
  if (chat.id === id) {
    if (chatRunning()) throw new UserError("The agent is still working in that chat. Stop it first.");
    newChat();
  }
  deleteChat(store, String(id));
}
