"use client";
import { useState, useTransition } from "react";
import { purgeVersion, restoreVersion, type ActionState } from "@/app/actions";
import type { TrashItem } from "@/core/tidy";
import { Confirm } from "./CardTools";
import { notify } from "./Flash";

export function TrashList({ items }: { items: TrashItem[] }) {
  const [asking, setAsking] = useState<TrashItem | null>(null);
  const [pending, start] = useTransition();
  const run = (action: (prev: ActionState, form: FormData) => Promise<ActionState>, id: string) =>
    start(async () => {
      const form = new FormData();
      form.set("id", id);
      const done = await action(null, form);
      if (done) notify(done);
    });
  return (
    <>
      <ul className="trash-list">
        {items.map((i) => (
          <li key={i.id} className="panel">
            <div>
              <b>{i.title}</b>
              <p className="muted small">
                {i.campaign} · {i.version} · deleted {i.deleted_at}
              </p>
            </div>
            <div className="inline-form">
              <button type="button" className="btn" disabled={pending} onClick={() => run(restoreVersion, i.id)}>
                Restore
              </button>
              <button type="button" className="btn danger" disabled={pending} onClick={() => setAsking(i)}>
                Delete for good
              </button>
            </div>
          </li>
        ))}
      </ul>
      {asking && (
        <Confirm title={`Delete ${asking.version} for good?`} action="Delete for good" onYes={() => run(purgeVersion, asking.id)} onClose={() => setAsking(null)}>
          Its video and project files are removed from this computer. This cannot be undone.
        </Confirm>
      )}
    </>
  );
}
