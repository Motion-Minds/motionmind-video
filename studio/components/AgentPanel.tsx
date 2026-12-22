"use client";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { AgentId, AgentMode } from "@/core/agent";
import { ACCEPT } from "@/core/attachments";
import type { ChatItem, ChatUpdate } from "@/lib/agent-chat";
import { renderChat } from "@/lib/markdown";
import { DraftFiles, pastedFiles, SentFiles, useDrafts } from "./ChatFiles";
import { ChatHistory } from "./ChatHistory";

const OPEN_EVENT = "motionmind:agent";
const MODE_KEY = "motionmind.agent-mode";
const AGENT_KEY = "motionmind.agent";

/** Also for chats with an agent that is not installed any more. */
const LABELS: Record<AgentId, string> = { claude: "Claude Code", codex: "Codex" };

/** Open the chat panel, with `text` ready to edit and send. */
export const openAgent = (text = "") => window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: text }));

const MODES: Record<AgentMode, string> = { edit: "Can make changes", read: "Read only" };
const READ_HINT = "Looks at files and answers. Changes nothing.";
const HINTS: Record<AgentId, Record<AgentMode, string>> = {
  claude: { edit: "Changes files in this workspace and runs MotionMind and HyperFrames. Other commands are refused.", read: READ_HINT },
  codex: { edit: "Changes files in this workspace, without internet access. It can create and render versions once you allow that in Codex (see the README); until then, use the Studio’s buttons.", read: READ_HINT },
};

const recall = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; // storage blocked: the defaults are fine
  }
};
const remember = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* see above */
  }
};

const TOOL_NOTE: Record<string, string> = { failed: "didn’t work", refused: "not allowed here" };

const STARTERS = ["What is in this workspace?", "Make a new video about …", "Fix the open review comments on this version"];

function useElapsed(since: number | null): string {
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (since === null) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [since]);
  const s = since === null ? 0 : Math.max(0, Math.floor((now - since) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function Message({ item }: { item: ChatItem }) {
  const html = useMemo(() => (item.kind === "agent" ? renderChat(item.text) : ""), [item]);
  if (item.kind === "agent") return <div className="prose chat-agent" dangerouslySetInnerHTML={{ __html: html }} />;
  if (item.kind === "tool")
    return (
      <div className={`chat-tool ${item.status}`}>
        <span className="chat-dot" aria-hidden />
        <span>{item.text}</span>
        {TOOL_NOTE[item.status ?? ""] && <span className="chat-tool-note">{TOOL_NOTE[item.status!]}</span>}
      </div>
    );
  if (item.kind === "error")
    return (
      <div className="result err" role="alert">
        {item.text}
      </div>
    );
  if (item.kind === "note") return <div className="muted small">{item.text}</div>;
  return (
    <>
      {item.files?.length ? <SentFiles files={item.files} /> : null}
      {item.text && <div className="chat-user">{item.text}</div>}
    </>
  );
}

/** Chat with an agent installed on this computer, beside every page. In the layout, so it stays open while moving around. */
export function AgentPanel({ agents, exposed, running }: { agents: { id: AgentId; label: string }[]; exposed: boolean; running: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<ChatItem[]>([]);
  const [since, setSince] = useState<number | null>(null);
  const [draft, setDraft] = useState("");
  const [mode, setMode] = useState<AgentMode>("edit");
  const [picked, setPicked] = useState<AgentId | null>(null);
  /** Who the current conversation is with; it cannot change halfway. */
  const [partner, setPartner] = useState<AgentId | null>(null);
  const agent = partner ?? agents.find((a) => a.id === picked)?.id ?? agents[0]?.id ?? "claude";
  const unavailable = exposed || !agents.length;
  const [problem, setProblem] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [history, setHistory] = useState(false);
  const { drafts, add, remove: takeOff, forget, uploading } = useDrafts(setProblem);
  const [dropping, setDropping] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  const opener = useRef<Element | null>(null);
  const elapsed = useElapsed(since);
  const busy = since !== null || sending;

  useEffect(() => {
    if (recall(MODE_KEY) === "read") setMode("read");
    setPicked(recall(AGENT_KEY) as AgentId | null);
    const onOpen = (e: Event) => {
      const text = (e as CustomEvent<string>).detail;
      opener.current = document.activeElement;
      setOpen(true);
      setHistory(false);
      // A half-written message is kept; the new text goes below it.
      if (text) setDraft((d) => (d.trim() && d.trim() !== text ? `${d.trim()}\n\n${text}` : text));
      requestAnimationFrame(() => input.current?.focus());
    };
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_EVENT, onOpen);
  }, []);

  // Connected while there is something to see, or a turn to wait for with the panel closed.
  const connect = !unavailable && (open || running || since !== null);
  useEffect(() => {
    if (!connect) return;
    let working = false;
    const source = new EventSource("/api/agent");
    source.onmessage = (e) => {
      const u = JSON.parse(e.data) as ChatUpdate;
      if ("items" in u) setItems(u.items);
      if ("item" in u) setItems((old) => (old.some((i) => i.id === u.item.id) ? old.map((i) => (i.id === u.item.id ? u.item : i)) : [...old, u.item]));
      if ("since" in u) {
        setSince(u.since);
        setPartner(u.agent);
        // The page behind it may show versions the agent just made.
        if (working && u.since === null) router.refresh();
        working = u.since !== null;
      }
    };
    return () => source.close();
  }, [connect, router]);

  // The page makes room on wide screens (globals.css).
  useEffect(() => {
    document.body.toggleAttribute("data-agent-open", open);
    return () => document.body.removeAttribute("data-agent-open");
  }, [open]);

  useLayoutEffect(() => {
    if (pinned.current && log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [items, open, since]);

  useLayoutEffect(() => {
    const el = input.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight + 2, 240)}px`;
  }, [draft, open]);

  const post = async (body: Record<string, unknown>) => {
    setProblem(null);
    try {
      const res = await fetch("/api/agent", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (res.ok) return true;
      const answer = (await res.json().catch(() => null)) as { message?: string } | null;
      setProblem(answer?.message ?? "The Studio could not do that.");
    } catch {
      setProblem("The Studio is not answering. Is it still running?");
    }
    return false;
  };
  const submit = async () => {
    const text = draft.trim();
    if ((!text && !drafts.length) || busy || uploading) return;
    pinned.current = true;
    setSending(true);
    if (await post({ action: "send", text, mode, agent, page: decodeURI(pathname), files: drafts.map((d) => d.file) })) {
      setDraft((d) => (d.trim() === text ? "" : d));
      forget(drafts.map((d) => d.key));
    }
    setSending(false);
  };
  const close = () => {
    setOpen(false);
    if (opener.current instanceof HTMLElement) opener.current.focus({ preventScroll: true });
  };
  const startNew = async () => {
    if (await post({ action: "new" })) setHistory(false);
    input.current?.focus();
  };
  const reopen = async (id: string) => {
    pinned.current = true;
    if (!(await post({ action: "open", id }))) return;
    setHistory(false);
    requestAnimationFrame(() => input.current?.focus());
  };
  const remove = (id: string) => post({ action: "delete", id });
  const pickMode = (m: AgentMode) => {
    setMode(m);
    remember(MODE_KEY, m);
  };
  const pickAgent = (id: AgentId) => {
    setPicked(id);
    remember(AGENT_KEY, id);
  };

  /** Links to a Studio page open in place; anything else in a new tab, so the chat is not lost. */
  const onLink = (e: React.MouseEvent) => {
    const a = (e.target as HTMLElement).closest("a");
    if (!a || e.metaKey || e.ctrlKey) return;
    e.preventDefault();
    const url = new URL(a.href, location.href);
    if (url.origin === location.origin && !url.pathname.startsWith("/media/")) router.push(url.pathname + url.search);
    else window.open(url, "_blank", "noopener,noreferrer");
  };

  return (
    <aside
      className={`agent ${open ? "open" : ""} ${dropping ? "dropping" : ""}`}
      aria-label="Chat with your agent"
      inert={!open}
      onKeyDown={(e) => e.key === "Escape" && !e.nativeEvent.isComposing && close()}
      // Also when the chat is off or shows the history: the browser would leave the Studio to open the file.
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDropping(!unavailable);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setDropping(false)}
      onDrop={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDropping(false);
        if (unavailable) return;
        setHistory(false);
        add(e.dataTransfer.files);
        requestAnimationFrame(() => input.current?.focus());
      }}
    >
      <header className="agent-head">
        <div>
          <h2>Agent</h2>
          {!unavailable && agents.length > 1 && !partner ? (
            <select value={agent} aria-label="Which agent to chat with" onChange={(e) => pickAgent(e.target.value as AgentId)}>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label}
                </option>
              ))}
            </select>
          ) : (
            !unavailable && (
              <span className="muted small" title={agents.length > 1 ? "Start a new chat to switch to another agent" : undefined}>
                {LABELS[agent]} on this computer
              </span>
            )
          )}
        </div>
        {items.length > 0 && (
          <button type="button" className="chip" disabled={since !== null} onClick={startNew}>
            New chat
          </button>
        )}
        {!unavailable && (
          <button
            type="button"
            className={`chip ${history ? "on" : ""}`}
            aria-pressed={history}
            disabled={since !== null}
            title={since !== null ? "Available when the agent is done" : undefined}
            onClick={() => setHistory((h) => !h)}
          >
            History
          </button>
        )}
        <button type="button" className="chip" onClick={close} aria-label="Close the chat">
          ✕
        </button>
      </header>

      {unavailable ? (
        <div className="agent-log">
          <div className="empty agent-off">
            {!exposed ? (
              <>
                <b>No agent was found.</b>
                <p>
                  Install Claude Code or Codex and sign in once by running <code>claude</code> or <code>codex</code> in a terminal, then restart the
                  Studio. Until then, copy the prompts into the agent you use.
                </p>
                <div className="inline-form">
                  <a className="btn" href="https://code.claude.com/docs/en/setup" target="_blank" rel="noreferrer">
                    Install Claude Code
                  </a>
                  <a className="btn" href="https://developers.openai.com/codex/cli" target="_blank" rel="noreferrer">
                    Install Codex
                  </a>
                </div>
              </>
            ) : (
              <>
                <b>The chat is off on this Studio.</b>
                <p>
                  It was started with <code>--host</code>, so other computers can reach it, and it has no login. Start it without <code>--host</code> to chat
                  here.
                </p>
              </>
            )}
          </div>
        </div>
      ) : history && since === null ? (
        <div className="agent-log">
          {problem && (
            <div className="result err" role="alert">
              {problem}
            </div>
          )}
          <ChatHistory labels={LABELS} onOpen={reopen} onDelete={remove} />
        </div>
      ) : (
        <>
          <div
            ref={log}
            className="agent-log"
            role="log"
            tabIndex={0}
            aria-label="Conversation"
            onClick={onLink}
            onScroll={(e) => (pinned.current = e.currentTarget.scrollHeight - e.currentTarget.scrollTop - e.currentTarget.clientHeight < 60)}
          >
            {items.length === 0 && (
              <div className="agent-hello">
                <p>Ask for a new video, a change or an explanation. The agent knows which version you have open.</p>
                {STARTERS.map((s) => (
                  <button key={s} type="button" className="chip" onClick={() => (setDraft(s), input.current?.focus())}>
                    {s}
                  </button>
                ))}
                {open && (
                  <div className="agent-recent">
                    <ChatHistory limit={3} labels={LABELS} onOpen={reopen} onDelete={remove} />
                  </div>
                )}
              </div>
            )}
            {items.map((i) => (
              <Message key={i.id} item={i} />
            ))}
            {since !== null && (
              <div className="chat-working muted small">
                <span className="spinner" aria-hidden /> Working… {elapsed}
              </div>
            )}
          </div>

          <form className="agent-form" onSubmit={(e) => (e.preventDefault(), void submit())}>
            {problem && (
              <div className="result err" role="alert">
                {problem}
              </div>
            )}
            <DraftFiles drafts={drafts} onRemove={(d) => (takeOff(d), input.current?.focus())} />
            <textarea
              ref={input}
              rows={2}
              value={draft}
              aria-label="Message to the agent"
              placeholder="Write to your agent, or paste or drop files…"
              onChange={(e) => setDraft(e.target.value)}
              onPaste={(e) => {
                const files = pastedFiles(e.clipboardData);
                if (!files.length) return;
                e.preventDefault();
                add(files);
              }}
              onKeyDown={(e) => {
                if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
                e.preventDefault();
                void submit();
              }}
            />
            <div className="agent-actions">
              <input
                ref={picker}
                type="file"
                multiple
                hidden
                accept={ACCEPT}
                onChange={(e) => {
                  add([...(e.target.files ?? [])]);
                  e.target.value = ""; // so the same file can be picked again
                }}
              />
              <button type="button" className="btn" onClick={() => picker.current?.click()}>
                Attach
              </button>
              <select value={mode} aria-label="What the agent may do" onChange={(e) => pickMode(e.target.value as AgentMode)}>
                {(Object.keys(MODES) as AgentMode[]).map((m) => (
                  <option key={m} value={m}>
                    {MODES[m]}
                  </option>
                ))}
              </select>
              {since !== null ? (
                <button type="button" className="btn" onClick={() => post({ action: "stop" })}>
                  Stop
                </button>
              ) : (
                <button type="submit" className="btn primary" disabled={(!draft.trim() && !drafts.length) || busy || uploading}>
                  Send
                </button>
              )}
            </div>
            <span className="muted small">{HINTS[agent][mode]}</span>
          </form>
        </>
      )}
    </aside>
  );
}
