"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { AgentId } from "@/core/agent";
import { ACCEPT } from "@/core/attachments";
import { copyText } from "@/lib/clipboard";
import { askMessage, type Ask } from "@/lib/prompts";
import { AgentSelect, SignInHelp } from "./AgentStatus";
import { AGENT_KEY, chooseAgent, HINTS, openAgent, postAgent, recall, remember, useAgentSince, useElapsed, useSignIn, type InstalledAgent } from "./agent-client";
import { DraftFiles, pastedFiles, useDrafts } from "./ChatFiles";
import { Icon } from "./Icon";

export type PageAsk = Exclude<Ask, { kind: "new" }>;

const PLACEHOLDER: Record<PageAsk["kind"], string> = {
  next: "Warmer ending, keep the rest…",
  build: "What it is about, who it is for, how long…",
};
const LABEL: Record<PageAsk["kind"], string> = { next: "What should change?", build: "What should this video be?" };

/** For people who bring their own project instead of asking for one. */
export function ProjectLinks({ brand, campaign }: { brand?: string; campaign?: string }) {
  const href = (mode: string) => `/new?${new URLSearchParams({ mode, ...(brand && { brand }), ...(campaign && { campaign }) })}`;
  return (
    <p className="ask-ways small">
      Or do it yourself: <Link href={href("track")}>Track a folder</Link> · <Link href={href("import")}>Copy a project in</Link> · <Link href={href("create")}>Start empty</Link>
    </p>
  );
}

/**
 * On a campaign and a version: say what you want and the agent makes it. Sending starts a new conversation and opens the agent window, where
 * the answer appears and the rest is discussed. Without an agent to talk to, the same message can be copied.
 */
export function AgentBox({ ask, agents, exposed, notes }: { ask: PageAsk; agents: InstalledAgent[]; exposed: boolean; notes?: { count: number; text: string } | null }) {
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<AgentId | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [copied, setCopied] = useState(false);
  const [dropping, setDropping] = useState(false);
  const { drafts, add, remove, forget, uploading } = useDrafts(setProblem);
  const input = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const since = useAgentSince();
  const elapsed = useElapsed(since);
  const off = exposed || !agents.length;
  const signIn = useSignIn(!off);
  const agent = chooseAgent(agents, picked, signIn);

  useEffect(() => setPicked(recall(AGENT_KEY) as AgentId | null), []);

  /** Puts a suggestion in the box, below anything already written, with the cursor at the end. */
  const insert = (more: string) => {
    setCopied(false);
    setText((t) => (!t.trim() ? more : t.includes(more) ? t : `${t.trim()}\n${more}`));
    requestAnimationFrame(() => {
      const el = input.current;
      el?.focus();
      el?.setSelectionRange(el.value.length, el.value.length);
    });
  };

  const empty = !text.trim() && !drafts.length;
  const send = async () => {
    if (empty || sending || uploading || since !== null) return;
    setSending(true);
    setProblem(null);
    const failure = await postAgent({ action: "send", fresh: true, mode: "edit", agent, text: askMessage(ask, text), page: decodeURI(location.pathname), files: drafts.map((d) => d.file) });
    setSending(false);
    if (failure) return setProblem(failure);
    setText("");
    forget(drafts.map((d) => d.key));
    openAgent();
  };
  const copy = async () => {
    if (!text.trim()) return input.current?.focus();
    const ok = await copyText(`Use the motionmind skill.\n\n${askMessage(ask, text)}`);
    setCopied(ok);
    if (!ok) setProblem("Couldn’t copy automatically. Select your text and press ⌘C (Ctrl+C).");
  };

  const action = ask.kind === "next" ? `Make v${ask.next}` : `Build ${ask.version}`;
  return (
    <div className="ask">
      <form
        className={`ask-box ${dropping ? "dropping" : ""}`}
        onSubmit={(e) => (e.preventDefault(), void (off ? copy() : send()))}
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          setDropping(!off);
        }}
        onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setDropping(false)}
        onDrop={(e) => {
          if (!e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          setDropping(false);
          if (!off) add(e.dataTransfer.files);
        }}
      >
        {ask.kind === "next" && ask.from && <span className="pill ask-from">From {ask.from}</span>}
        <DraftFiles drafts={drafts} onRemove={(d) => (remove(d), input.current?.focus())} />
        <textarea
          ref={input}
          rows={2}
          value={text}
          aria-label={LABEL[ask.kind]}
          placeholder={PLACEHOLDER[ask.kind]}
          onChange={(e) => (setCopied(false), setText(e.target.value))}
          onPaste={(e) => {
            const files = pastedFiles(e.clipboardData);
            if (!files.length || off) return;
            e.preventDefault();
            add(files);
          }}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
            e.preventDefault();
            e.currentTarget.form?.requestSubmit();
          }}
        />
        <div className="ask-actions">
          {!off && (
            <>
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
              <button type="button" className="icon-btn" title="Attach files" aria-label="Attach files" onClick={() => picker.current?.click()}>
                <Icon name="attach" />
              </button>
            </>
          )}
          {!off && <AgentSelect agents={agents} value={agent} states={signIn} onChange={(id) => (setPicked(id), remember(AGENT_KEY, id))} />}
          {off ? (
            <button type="submit" className="send">
              {copied ? "Copied ✓" : "Copy prompt"}
            </button>
          ) : (
            <button type="submit" className="send" disabled={empty || sending || uploading || since !== null}>
              {sending ? "Sending…" : action}
              <Icon name="send" />
            </button>
          )}
        </div>
      </form>

      {problem && (
        <div className="result err" role="alert">
          {problem}
        </div>
      )}
      {!off && <SignInHelp agent={agent} state={signIn[agent]} />}
      {since !== null && (
        <p className="ask-note">
          <span className="spinner" aria-hidden /> The agent is working on something ({elapsed}).
          <button type="button" className="link" onClick={() => openAgent()}>
            Show the chat
          </button>
        </p>
      )}
      {off && (
        <p className="ask-off">
          {exposed ? "The chat is off on this Studio, so paste the prompt into your own agent." : "No agent was found on this computer. Copy the prompt into the agent you use, or"}{" "}
          <button type="button" className="link" onClick={() => openAgent()}>
            {exposed ? "Why?" : "set one up"}
          </button>
          {!exposed && "."}
        </p>
      )}
      {notes && (
        <button type="button" className="quiet" onClick={() => insert(notes.text)}>
          <Icon name="plus" />
          Add {notes.count} open review note{notes.count === 1 ? "" : "s"}
        </button>
      )}
      {!off && agent === "codex" && <p className="muted small">{HINTS.codex.edit}</p>}
    </div>
  );
}
