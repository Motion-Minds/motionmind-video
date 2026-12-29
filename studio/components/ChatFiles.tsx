"use client";
import { useRef, useState } from "react";
import { attachmentKind, attachmentProblem, MAX_FILES, PART_BYTES, UPLOADS } from "@/core/attachments";

export interface Draft {
  key: number;
  name: string;
  /** 0 to 1. */
  progress: number;
  /** Its name in the workspace, once it has arrived. */
  file: string | null;
}

const describe = (about: object) => ({ "X-Upload": encodeURIComponent(JSON.stringify(about)) });

/** Send a file to the workspace in parts; returns the name it got there. */
async function upload(file: File, signal: AbortSignal, onProgress: (share: number) => void): Promise<string> {
  let name: string | undefined;
  for (let offset = 0; offset < file.size; offset += PART_BYTES) {
    const res = await fetch("/api/agent/upload", {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream", ...describe({ name: file.name, size: file.size, offset, file: name, modified: file.lastModified }) },
      body: file.slice(offset, offset + PART_BYTES),
      signal,
    });
    const answer = (await res.json().catch(() => null)) as { file?: string; message?: string } | null;
    if (!res.ok || !answer?.file) throw new Error(answer?.message ?? `“${file.name}” could not be attached.`);
    name = answer.file;
    onProgress(Math.min(1, (offset + PART_BYTES) / file.size));
  }
  return name!;
}

const discard = (file: string) => void fetch("/api/agent/upload", { method: "DELETE", headers: describe({ file }) }).catch(() => {});

/** The files of the message being written. They start uploading as soon as they are added. */
export function useDrafts(onProblem: (message: string | null) => void) {
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const uploads = useRef(new Map<number, AbortController>());
  const next = useRef(1);

  const add = (files: Iterable<File>) => {
    onProblem(null);
    let room = MAX_FILES - uploads.current.size;
    for (const file of files) {
      const problem = room > 0 ? attachmentProblem(file.name, file.size) : `Attach at most ${MAX_FILES} files to a message.`;
      if (problem) {
        onProblem(problem);
        continue;
      }
      room--;
      const key = next.current++;
      const abort = new AbortController();
      uploads.current.set(key, abort);
      const change = (to: Partial<Draft>) => setDrafts((all) => all.map((d) => (d.key === key ? { ...d, ...to } : d)));
      setDrafts((all) => [...all, { key, name: file.name, progress: 0, file: null }]);
      upload(file, abort.signal, (progress) => change({ progress })).then(
        // Taken off while the last part was on its way.
        (name) => (abort.signal.aborted ? discard(name) : change({ file: name })),
        (err: Error) => {
          if (abort.signal.aborted) return;
          onProblem(err instanceof TypeError ? "The Studio is not answering. Is it still running?" : err.message);
          forget([key]);
        },
      );
    }
  };
  const forget = (keys: number[]) => {
    keys.forEach((k) => uploads.current.delete(k));
    setDrafts((all) => all.filter((d) => !keys.includes(d.key)));
  };
  const remove = (d: Draft) => {
    uploads.current.get(d.key)?.abort();
    if (d.file) discard(d.file);
    forget([d.key]);
  };
  return { drafts, add, remove, forget, uploading: drafts.some((d) => !d.file) };
}

const mediaOf = (file: string) => `/media/${UPLOADS}/${encodeURIComponent(file)}`;
/** Without the random part that keeps names apart. */
const plainName = (file: string) => file.replace(/-[0-9a-f]{6}(\.[^.]+)$/, "$1");

function Preview({ file, name }: { file: string; name: string }) {
  const kind = attachmentKind(file);
  if (kind === "image") return <img src={mediaOf(file)} alt={name} loading="lazy" />;
  if (kind === "video") return <video src={mediaOf(file)} preload="metadata" muted playsInline aria-label={name} />;
  return <span className="chat-file-name">{name}</span>;
}

/** Attachments of a sent message; each opens in a new tab. */
export function SentFiles({ files }: { files: string[] }) {
  return (
    <div className="chat-files">
      {files.map((f) => (
        <a key={f} className="chat-file" href={mediaOf(f)} target="_blank" rel="noreferrer" title={plainName(f)}>
          <Preview file={f} name={plainName(f)} />
        </a>
      ))}
    </div>
  );
}

export function DraftFiles({ drafts, onRemove }: { drafts: Draft[]; onRemove: (d: Draft) => void }) {
  if (!drafts.length) return null;
  return (
    <ul className="chat-files" aria-label="Attached files">
      {drafts.map((d) => (
        <li key={d.key} className="chat-file" title={d.name}>
          {d.file ? (
            <Preview file={d.file} name={d.name} />
          ) : (
            <span className="chat-file-name" role="status">
              {d.name}
              <span className="muted">{d.progress < 1 ? `${Math.round(d.progress * 100)}%` : "Getting it ready…"}</span>
            </span>
          )}
          <button type="button" className="chat-file-remove" aria-label={`Remove ${d.name}`} onClick={() => onRemove(d)}>
            ✕
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Files on the clipboard, or none when text was meant: Word and Excel add a picture of the text they copy. */
export function pastedFiles(data: DataTransfer): File[] {
  return data.types.includes("text/html") && data.types.includes("text/plain") ? [] : [...data.files];
}
