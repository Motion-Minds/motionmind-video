"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { deleteVersion, pinVersion, promoteRun, restoreVersion, type ActionState } from "@/app/actions";
import type { Stage } from "@/lib/hub";
import { notify } from "./Flash";

const ICONS = {
  pin: <path d="M9 4h6l-1 6 3 3v2H7v-2l3-3zM12 15v5" />,
  archive: <path d="M4 5h16v4H4zM5.5 9v10h13V9M10 13h4" />,
  unarchive: <path d="M4 5h16v4H4zM5.5 9v10h13V9M12 17v-5M9.8 14l2.2-2.2 2.2 2.2" />,
  delete: <path d="M5 7h14M10 7V4.5h4V7M7 7l.8 12.5h8.4L17 7M10.3 10.5v5.5M13.7 10.5v5.5" />,
};

const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};

/** Asks before something that is hard to miss later. Rendered only while it is open. */
export function Confirm({ title, children, action, onYes, onClose }: { title: string; children: React.ReactNode; action: string; onYes: () => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  return (
    <dialog ref={dialog} className="confirm-dialog" aria-label={title} onClose={onClose} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="confirm-body">
        <h2>{title}</h2>
        <p>{children}</p>
        <div className="inline-form">
          <button type="button" className="btn" onClick={onClose} autoFocus>
            Cancel
          </button>
          <button type="button" className="btn danger" onClick={() => (onClose(), onYes())}>
            {action}
          </button>
        </div>
      </div>
    </dialog>
  );
}

/** Pin, archive and delete on a card. They lie beside the card's link, not in it: a button inside a link is neither. */
export function CardTools({ project, version, runId, stage, pinned }: { project: string; version: string; runId: string | null; stage: Stage | null; pinned: boolean }) {
  const [asking, setAsking] = useState<"archive" | "delete" | null>(null);
  const [pending, start] = useTransition();
  const [brand, campaign] = project.split("/");
  const ref = { brand, campaign, version };

  const run = (action: () => Promise<ActionState>, undo?: (done: NonNullable<ActionState>) => (() => Promise<ActionState>) | null) =>
    start(async () => {
      const done = await action();
      if (done) notify(done, done.ok ? (undo?.(done) ?? null) : null);
    });
  const move = (to: Stage) => promoteRun(null, form({ run_id: runId!, stage: to }));
  const pin = () =>
    start(async () => {
      const done = await pinVersion(null, form({ ...ref, pinned: pinned ? "" : "on" }));
      if (done && !done.ok) notify(done); // success shows on the card itself
    });
  const archive = () => run(() => move("archived"), () => (stage === "staging" ? () => move("staging") : null));
  const remove = () => run(() => deleteVersion(null, form(ref)), (done) => (done.trashId ? () => restoreVersion(null, form({ id: done.trashId! })) : null));

  const button = (icon: keyof typeof ICONS, label: string, onClick: () => void, pressed?: boolean) => (
    <button type="button" className={`card-tool ${pressed ? "on" : ""}`} title={label} aria-label={`${label}: ${version}`} aria-pressed={pressed} disabled={pending} onClick={onClick}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {ICONS[icon]}
      </svg>
    </button>
  );
  return (
    <>
      <div className="card-tools">
        {button("pin", pinned ? "Unpin" : "Pin to the top", pin, pinned)}
        {/* Only a logged version has a stage. */}
        {runId &&
          (stage === "archived"
            ? button("unarchive", "Move back to staging", () => run(() => move("staging")))
            : button("archive", "Archive", () => (stage === "production" ? setAsking("archive") : archive())))}
        {button("delete", "Delete", () => setAsking("delete"))}
      </div>
      {asking === "archive" && (
        <Confirm title={`Take ${version} out of production?`} action="Archive" onYes={archive} onClose={() => setAsking(null)}>
          It is the version marked as live. Its video is kept.
        </Confirm>
      )}
      {asking === "delete" && (
        <Confirm title={`Delete ${version}?`} action="Delete" onYes={remove} onClose={() => setAsking(null)}>
          The video and its project files move to the trash. You can restore them from there.
        </Confirm>
      )}
    </>
  );
}
