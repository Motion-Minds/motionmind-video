"use client";
import { usePathname, useRouter } from "next/navigation";
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { AgentId, AgentMode } from "@/core/agent";
import { ACCEPT } from "@/core/attachments";
import type { ChatItem, ChatUpdate } from "@/lib/agent-chat";
import { lastAnswers, pendingReplies, splitAnswer } from "@/lib/answers";
import { renderChat } from "@/lib/markdown";
import { copyText } from "@/lib/clipboard";
import { ProjectLinks } from "./AgentBox";
import { AnswerVersions } from "./AnswerVersions";
import { AgentSelect, LABELS, SignInHelp, Signed } from "./AgentStatus";
import { AGENT_KEY, besidePage, checkSignIn, chooseAgent, HINTS, isMac, LANGUAGE_KEY, MODE_KEY, onOpenAgent, onOpenAsk, openAgent, openAsk, postAgent, publishAgentSince, recall, remember, useElapsed, useSignIn, type InstalledAgent } from "./agent-client";
import { usageLine } from "@/lib/usage";
import { shortName, shortVersion, type Project } from "@/lib/projects";
import { askMessage, chatStarters, FORMAT_OPTIONS, importMessage, projectMessage } from "@/lib/prompts";
import { DraftFiles, pastedFiles, SentFiles, useDrafts } from "./ChatFiles";
import { ChatHistory } from "./ChatHistory";
import { Icon } from "./Icon";
import { ProjectChip, ProjectPicker, ProjectStrip, useProjects } from "./ProjectPicker";

const MODES: Record<AgentMode, string> = { edit: "Can edit", read: "Read only" };

const TOOL_NOTE: Record<string, string> = { failed: "didn’t work", refused: "not allowed here" };

function Message({ item }: { item: ChatItem }) {
  const html = useMemo(() => (item.kind === "agent" ? renderChat(splitAnswer(item.text).text) : ""), [item]);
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

/**
 * The agent window: a popup that starts with the projects to go on with and a box to write in, and then shows the conversation.
 * `ask` is that start for a new conversation; an empty chat looks the same. On pages with a video to watch it is beside the page. In the layout, so it survives moving around; closed while the agent works, it leaves a small button.
 */
export function AgentPanel({ agents, exposed, active }: { agents: InstalledAgent[]; exposed: boolean; /** Working, or waiting for an answer, when the page was loaded. */ active: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [screen, setScreen] = useState<"ask" | "chat">("chat");
  /** The popup is for finished work instead of something new. */
  const [taking, setTaking] = useState(false);
  const [place, setPlace] = useState<"popup" | "side">("popup");
  /** The agent finished while the window was closed. */
  const [news, setNews] = useState(false);
  const [items, setItems] = useState<ChatItem[]>([]);
  /** False until the server said what is in the conversation. */
  const [loaded, setLoaded] = useState(false);
  const [since, setSince] = useState<number | null>(null);
  const [draft, setDraft] = useState("");
  const [mode, setMode] = useState<AgentMode>("edit");
  const [picked, setPicked] = useState<AgentId | null>(null);
  /** Who the current conversation is with; it cannot change halfway. */
  const [partner, setPartner] = useState<AgentId | null>(null);
  const unavailable = exposed || !agents.length;
  const signIn = useSignIn(!unavailable);
  const asking = screen === "ask";
  const importing = asking && taking;
  /** Nothing said yet in what this message goes to. */
  const starting = asking || (loaded && !items.length);
  // A new conversation can be with anyone.
  const agent = (!asking && partner) || chooseAgent(agents, picked, signIn);
  const [problem, setProblem] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [history, setHistory] = useState(false);
  /** What the next message is about, picked from the list. */
  const [project, setProject] = useState<Project | null>(null);
  const [picking, setPicking] = useState(false);
  const [format, setFormat] = useState("");
  const [copied, setCopied] = useState(false);
  const answered = useProjects(open && starting && place === "popup");
  const projects = answered === "failed" ? [] : answered;
  const { drafts, add, remove: takeOff, forget, uploading } = useDrafts(setProblem);
  const [dropping, setDropping] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  const dialog = useRef<HTMLDialogElement>(null);
  /** For listeners that are set up once. */
  const now = useRef({ open, screen, pathname });
  now.current = { open, screen, pathname };
  const elapsed = useElapsed(since);
  const busy = since !== null || sending;

  useEffect(() => {
    // The agent box and the Settings page change these too.
    const restore = () => {
      setMode(recall(MODE_KEY) === "read" ? "read" : "edit");
      setPicked(recall(AGENT_KEY) as AgentId | null);
    };
    restore();
    const offAsk = onOpenAsk((taking) => {
      setTaking(taking);
      if (taking) setProject(null);
      setPicking(false);
      setHistory(false);
      setProblem(null);
      setCopied(false);
      restore();
      setScreen("ask");
      setPlace("popup");
      setOpen(true);
    });
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "k" || e.shiftKey || e.altKey || !(isMac() ? e.metaKey : e.ctrlKey)) return;
      e.preventDefault();
      if (now.current.open && now.current.screen === "ask") setOpen(false);
      else openAsk();
    };
    window.addEventListener("keydown", onKey);
    const offAgent = onOpenAgent((text) => {
      // Sent from the popup: the answer appears in the same place.
      if (!now.current.open) setPlace(besidePage(now.current.pathname) ? "side" : "popup");
      setScreen("chat");
      setOpen(true);
      setHistory(false);
      restore();
      // A half-written message is kept; the new text goes below it.
      if (text) setDraft((d) => (d.trim() && d.trim() !== text ? `${d.trim()}\n\n${text}` : text));
    });
    return () => {
      offAsk();
      offAgent();
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  // A popup is modal: the page behind it is inert, and the browser gives the focus back afterwards. Beside a page it is not.
  useLayoutEffect(() => {
    const el = dialog.current;
    if (!el) return;
    el.close();
    if (!open) return;
    setNews(false);
    if (place === "popup") el.showModal();
    else el.show();
  }, [open, place]);
  useEffect(() => {
    if (!open) return;
    const id = requestAnimationFrame(() => input.current?.focus());
    return () => cancelAnimationFrame(id);
  }, [open, place, screen]);

  // A popup would cover the page someone just went to: it moves beside a video, and closes elsewhere.
  const from = useRef(pathname);
  useEffect(() => {
    if (from.current === pathname) return;
    from.current = pathname;
    if (place !== "popup") return;
    if (screen === "chat" && besidePage(pathname)) setPlace("side");
    else setOpen(false);
  }, [pathname, place, screen]);
  useEffect(() => publishAgentSince(since), [since]);

  // Connected while there is something to see, or a turn to wait for with the panel closed.
  const connect = !unavailable && (open || active || since !== null);
  useEffect(() => {
    if (!connect) return;
    let working = false;
    const source = new EventSource("/api/agent");
    source.onmessage = (e) => {
      const u = JSON.parse(e.data) as ChatUpdate;
      if ("items" in u) {
        setItems(u.items);
        setLoaded(true);
      }
      if ("item" in u) setItems((old) => (old.some((i) => i.id === u.item.id) ? old.map((i) => (i.id === u.item.id ? u.item : i)) : [...old, u.item]));
      if ("since" in u) {
        setSince(u.since);
        setPartner(u.agent);
        // The page behind it may show versions the agent just made.
        if (working && u.since === null) {
          router.refresh();
          if (!now.current.open) setNews(true);
        }
        working = u.since !== null;
      }
    };
    return () => source.close();
  }, [connect, router]);

  // The page makes room for the conversation on wide screens, messages in the corner for the small button (globals.css).
  const side = open && place === "side";
  const replies = useMemo(() => (since === null ? pendingReplies(items) : []), [items, since]);
  const answers = useMemo(() => lastAnswers(items, since !== null), [items, since]);
  const waiting = replies.length > 0;
  const pill = !open && (since !== null || news || waiting);
  useEffect(() => {
    document.body.toggleAttribute("data-agent-open", side);
    document.body.toggleAttribute("data-agent-pill", pill);
    return () => {
      document.body.removeAttribute("data-agent-open");
      document.body.removeAttribute("data-agent-pill");
    };
  }, [side, pill]);

  /** Stay at the newest message, unless the person scrolled up. */
  const follow = () => {
    if (pinned.current && log.current) log.current.scrollTop = log.current.scrollHeight;
  };
  useLayoutEffect(follow, [items, open, since, screen]);

  useLayoutEffect(() => {
    const el = input.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight + 2, 240)}px`;
  }, [draft, open, screen]);

  const post = async (body: Record<string, unknown>) => {
    setProblem(null);
    const failure = await postAgent(body);
    if (failure) setProblem(failure);
    return !failure;
  };
  const message = () => importing ? importMessage(draft, recall(LANGUAGE_KEY)) : askMessage({ kind: "new" }, project ? projectMessage(project, draft) : draft, starting && !project ? format : "");
  /** Without an agent on this computer: the same message, for the one they use. */
  const copy = async () => {
    if (!draft.trim()) return input.current?.focus();
    const ok = await copyText(`Use the motionmind skill.\n\n${message()}`);
    setCopied(ok);
    if (!ok) setProblem("Couldn’t copy automatically. Select your text and press ⌘C (Ctrl+C).");
  };
  const submit = async () => {
    if (unavailable) return copy();
    const text = draft.trim();
    if ((!text && !drafts.length) || busy || uploading) return;
    if (importing && mode === "read") return setProblem("The agent may only read now, and importing copies files. Choose “Can edit” below first.");
    pinned.current = true;
    setSending(true);
    if (await post({ action: "send", fresh: asking, text: message(), mode, agent, page: decodeURI(pathname), files: drafts.map((d) => d.file) })) {
      setProject(null); // the conversation knows it from here
      setFormat("");
      setScreen("chat");
      setDraft((d) => (d.trim() === text ? "" : d));
      forget(drafts.map((d) => d.key));
    }
    setSending(false);
  };
  /** A reply the agent offered; anything half-written stays in the box. */
  const reply = async (text: string) => {
    if (busy) return;
    pinned.current = true;
    setSending(true);
    await post({ action: "send", text, mode, agent, page: decodeURI(pathname), files: [] });
    setSending(false);
    input.current?.focus();
  };
  /** Back to writing, at the end of what is there. */
  const write = () =>
    requestAnimationFrame(() => {
      const el = input.current;
      el?.focus();
      el?.setSelectionRange(el.value.length, el.value.length);
    });
  /** Start a message about a version; the person writes the rest. */
  const askAbout = (version: string) => {
    setDraft((d) => (d.includes(version) ? d : `${d.trim() ? `${d.trim()}\n` : ""}${version}: `));
    write();
  };
  const close = () => setOpen(false);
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
    if (url.origin === location.origin && !url.pathname.startsWith("/media/")) {
      if (place === "popup" && url.pathname === location.pathname) close();
      router.push(url.pathname + url.search);
    } else window.open(url, "_blank", "noopener,noreferrer");
  };

  const failed = items.at(-1)?.kind === "error";
  // Being signed out is a common reason, and the agent's own message says it in terminal words.
  useEffect(() => {
    if (failed) void checkSignIn(true);
  }, [failed]);
  const popupStart = starting && place === "popup";
  const about = project && [shortName(project), project.from && shortVersion(project.from)].filter(Boolean).join(" ");
  const placeholder = importing
    ? "Or paste where it is, e.g. ~/Movies/exports. Add anything the agent should know…"
    : about
    ? `What should happen with ${about}?`
    : !popupStart
      ? "Write to your agent, or paste or drop files…"
      : projects?.length
        ? "Describe your video, or pick a project to go on with…"
        : "A 15-second promo for my cafe opening on Saturday…";
  /** The chat without an agent explains how to get one. */
  const off = unavailable && !asking;
  const title = history ? "Earlier chats" : off ? "Agent" : importing ? "Import what you already made" : !starting ? null : place === "popup" ? "What do you want to make?" : pathname.startsWith("/r/") ? "Ask about this version" : "Ask your agent";
  return (
    <>
      <dialog
        ref={dialog}
        className={`agent ${place} ${(starting && !history) || off ? "fresh" : ""} ${dropping ? "dropping" : ""}`}
        aria-label={title ?? "Chat with your agent"}
        onKeyDown={(e) => e.key === "Escape" && !e.nativeEvent.isComposing && (e.preventDefault(), close())}
        onCancel={(e) => e.target === e.currentTarget && (e.preventDefault(), close())}
        // The browser may close it without asking; ignore the late event of a window that is open again.
        onClose={(e) => !e.currentTarget.open && close()}
        // The shade around a popup belongs to the dialog itself; everything inside has its own element.
        onPointerDown={(e) => place === "popup" && e.target === e.currentTarget && close()}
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
          const folder = [...e.dataTransfer.items].some((i) => i.webkitGetAsEntry()?.isDirectory);
          if (!folder) add(e.dataTransfer.files);
          else setProblem("A browser does not tell where a dropped folder is. Paste its path below instead (on a Mac: select it in Finder, then ⌥⌘C).");
          requestAnimationFrame(() => input.current?.focus());
        }}
      >
        <div
          className="agent-chat"
          // A link to a page of the Studio: the popup would cover it. Links in the conversation have their own rule (onLink).
          onClick={(e) => place === "popup" && !e.metaKey && !e.ctrlKey && (e.target as HTMLElement).closest("a:not([target])") && !(e.target as HTMLElement).closest(".agent-log") && close()}
        >
          <header className="agent-head">
            <div>
              {title ? (
                <h2>{title}</h2>
              ) : (
                <>
                  <b title={agents.length > 1 ? "Start a new chat to switch to another agent" : undefined}>{LABELS[agent]}</b>
                  <Signed state={signIn[agent]} />
                </>
              )}
            </div>
            {!starting && !history && !off && (
              <button type="button" className="quiet" disabled={since !== null} onClick={startNew}>
                <Icon name="plus" />
                New chat
              </button>
            )}
            {!unavailable && (
              <button
                type="button"
                className="icon-btn"
                aria-label="Earlier chats"
                aria-pressed={history}
                disabled={since !== null}
                title={since !== null ? "Available when the agent is done" : "Earlier chats"}
                onClick={() => (setScreen("chat"), setHistory((h) => !h))}
              >
                <Icon name="history" />
              </button>
            )}
            <button type="button" className="icon-btn" onClick={close} title={since !== null ? "Minimise; the agent keeps working" : "Close"} aria-label={since !== null ? "Minimise" : "Close"}>
              <Icon name={since !== null ? "minimise" : "close"} />
            </button>
          </header>

          {off ? (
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
              {starting ? (
                <div className="agent-start">
                  {importing ? (
                    <>
                      {!unavailable && (
                        <button type="button" className="import-drop" onClick={() => picker.current?.click()}>
                          <Icon name="attach" />
                          <b>Drop videos or images here</b>
                          <span className="muted small">or click to choose. Up to 10 at a time; for more, paste their folder below.</span>
                        </button>
                      )}
                      <p className="muted small">They are copied into this workspace as archived versions. Your originals stay as they are.</p>
                    </>
                  ) : place === "side" ? (
                    <div className="agent-starters">
                      {chatStarters(pathname).map((s) => (
                        <button key={s} type="button" onClick={() => (setDraft(s), write())}>
                          {s.replace(/[\s:]+$/, "")}
                          <Icon name="next" />
                        </button>
                      ))}
                    </div>
                  ) : projects && !projects.length ? null : (
                    <ProjectStrip projects={projects} picked={project} onPick={(p) => (setProject(p), setCopied(false), write())} onAll={() => setPicking(true)} />
                  )}
                </div>
              ) : (
                <div
                  ref={log}
                  className="agent-log"
                  role="log"
                  tabIndex={0}
                  aria-label="Conversation"
                  onClick={onLink}
                  onScroll={(e) => (pinned.current = e.currentTarget.scrollHeight - e.currentTarget.scrollTop - e.currentTarget.clientHeight < 60)}
                >
                  {items.map((i) => (
                    <Fragment key={i.id}>
                      <Message item={i} />
                      {i.usage && <div className="muted small">{usageLine(i.usage)}</div>}
                      {answers.has(i.id) && <AnswerVersions text={i.text} onAsk={askAbout} onShow={follow} />}
                    </Fragment>
                  ))}
                  {waiting && (
                    <div className="chat-replies" role="group" aria-label="Answer the agent">
                      {replies.map((r, n) => (
                        <button key={r} type="button" className={`btn ${n ? "" : "primary"}`} disabled={busy} onClick={() => void reply(r)}>
                          {r}
                        </button>
                      ))}
                      <button type="button" className="chip" onClick={() => input.current?.focus()}>
                        Something else…
                      </button>
                    </div>
                  )}
                  {since !== null && (
                    <div className="chat-working muted small">
                      <span className="spinner" aria-hidden /> Working… {elapsed}
                    </div>
                  )}
                </div>
              )}

              <form className="agent-form" onSubmit={(e) => (e.preventDefault(), void submit())}>
                {problem && (
                  <div className="result err" role="alert">
                    {problem}
                  </div>
                )}
                {!unavailable && <SignInHelp agent={agent} state={signIn[agent]} />}
                {asking && since !== null && (
                  <p className="ask-note">
                    <span className="spinner" aria-hidden /> The agent is working on something ({elapsed}).
                    <button type="button" className="link" onClick={() => setScreen("chat")}>
                      Show the chat
                    </button>
                  </p>
                )}
                <div className="agent-compose">
                  {project && !popupStart && <ProjectChip project={project} onRemove={() => (setProject(null), input.current?.focus())} />}
                  <DraftFiles drafts={drafts} onRemove={(d) => (takeOff(d), input.current?.focus())} />
                  <textarea
                    ref={input}
                    rows={2}
                    value={draft}
                    aria-label="Message to the agent"
                    placeholder={placeholder}
                    onChange={(e) => (setCopied(false), setDraft(e.target.value))}
                    onPaste={(e) => {
                      const files = pastedFiles(e.clipboardData);
                      if (!files.length || unavailable) return;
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
                    {!unavailable && (
                      <button type="button" className="icon-btn" title="Attach files" aria-label="Attach files" onClick={() => picker.current?.click()}>
                        <Icon name="attach" />
                      </button>
                    )}
                    {!popupStart && (
                      <button type="button" className="icon-btn" title="Use an existing project" aria-label="Use an existing project" aria-haspopup="dialog" onClick={() => setPicking(true)}>
                        <Icon name="folder" />
                      </button>
                    )}
                    {starting && !unavailable && <AgentSelect agents={agents} value={agent} states={signIn} onChange={pickAgent} />}
                    {!unavailable && (
                      <select value={mode} aria-label="What the agent may do" title={HINTS[agent][mode]} onChange={(e) => pickMode(e.target.value as AgentMode)}>
                        {(Object.keys(MODES) as AgentMode[]).map((m) => (
                          <option key={m} value={m}>
                            {MODES[m]}
                          </option>
                        ))}
                      </select>
                    )}
                    {popupStart && !project && !importing && (
                      <select value={format} aria-label="Format" onChange={(e) => setFormat(e.target.value)}>
                        <option value="">Any format</option>
                        {FORMAT_OPTIONS.map((f) => (
                          <option key={f}>{f}</option>
                        ))}
                      </select>
                    )}
                    {unavailable ? (
                      <button type="submit" className="send">
                        {copied ? "Copied ✓" : "Copy prompt"}
                      </button>
                    ) : since !== null && !asking ? (
                      <button type="button" className="send stop" title="Stop the agent" aria-label="Stop the agent" onClick={() => post({ action: "stop" })}>
                        <Icon name="stop" />
                      </button>
                    ) : (
                      <button type="submit" className="send" title="Send" aria-label="Send" disabled={(!draft.trim() && !drafts.length) || busy || uploading}>
                        <Icon name="send" />
                      </button>
                    )}
                  </div>
                </div>
                {!unavailable && agent === "codex" && mode === "edit" && starting && <p className="muted small">{HINTS.codex.edit}</p>}
                {unavailable && (
                  <p className="ask-off">
                    {exposed ? "The chat is off on this Studio, so paste the prompt into your own agent." : "No agent was found on this computer. Copy the prompt into the agent you use, or"}{" "}
                    <button type="button" className="link" onClick={() => setScreen("chat")}>
                      {exposed ? "Why?" : "set one up"}
                    </button>
                    {!exposed && "."}
                  </p>
                )}
                {popupStart && !importing && projects?.length === 0 && <ProjectLinks />}
              </form>
            </>
          )}
          {picking && <ProjectPicker onClose={() => setPicking(false)} onPick={(p) => (setProject(p), setCopied(false), setPicking(false), write())} />}
        </div>
      </dialog>
      {pill && (
        <button type="button" className={`agent-pill ${since === null ? "news" : ""}`} onClick={() => openAgent()}>
          {since !== null ? <span className="spinner" aria-hidden /> : <span className="chat-dot" aria-hidden />}
          {since !== null ? `Agent working · ${elapsed}` : failed ? "The agent ran into a problem" : waiting ? "Waiting for your answer" : "Your agent answered"}
          <b>Open</b>
        </button>
      )}
      <span className="sr-only" aria-live="polite">
        {!open && news ? (failed ? "The agent ran into a problem." : waiting ? "Your agent is waiting for your answer." : "Your agent answered.") : ""}
      </span>
    </>
  );
}
