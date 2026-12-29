"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

interface Spent {
  credits: number;
  count: number;
  since: string | null;
}

async function load<T>(url: string): Promise<T> {
  const res = await fetch(url);
  const data = await res.json();
  if (!res.ok) throw new Error(data.message ?? "Higgsfield did not answer.");
  return data as T;
}

/** Asked from the browser, so the page does not wait for Higgsfield. */
export function HiggsfieldSpent() {
  const [state, setState] = useState<{ left: number | null; spent: Spent } | string | null>(null);
  useEffect(() => {
    let gone = false;
    Promise.all([load<{ credits?: number | null }>("/api/higgsfield"), load<Spent>("/api/higgsfield?spent")])
      .then(([account, spent]) => !gone && setState({ left: account.credits ?? null, spent }))
      .catch((err: Error) => !gone && setState(err.message));
    return () => void (gone = true);
  }, []);
  if (state === null) return <p className="muted">Asking Higgsfield…</p>;
  if (typeof state === "string") return <p className="muted">{state}</p>;
  const { left, spent } = state;
  return (
    <>
      <dl className="kv">
        <dt>Credits left</dt>
        <dd>{left ?? "unknown"}</dd>
        <dt>Spent lately</dt>
        <dd>{spent.since ? `${spent.credits} credits in ${spent.count} payments since ${new Date(spent.since).toLocaleDateString()}` : "No payments found"}</dd>
      </dl>
      <p className="muted small">
        The latest 100 payments of the whole account, also those made outside MotionMind. <Link href="/higgsfield">Latest generations</Link>
      </p>
    </>
  );
}
