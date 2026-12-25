// What the panel reads out of an agent's answer besides the text: the replies it offers, and the versions it links to.
// An answer can repeat what stands in a file, so both are only shown: a reply is sent word for word as its button says,
// and a version is looked up in the workspace.

/** Last line of an answer that waits for a decision, as asked for in core/agent.ts: [[Make it|Show me another idea]]. Also half of it, while it is being written. */
const OFFER = /(?:^|\n)[ \t]*[*_`]{0,3}\[(?:\[([^[\]\n]*)(\]\]|\]?))?[*_`]{0,3}\s*$/;
const MAX_REPLIES = 4;
const MAX_LENGTH = 80;

/** The answer without that line, and the replies in it. */
export function splitAnswer(text: string): { text: string; replies: string[] } {
  const m = OFFER.exec(text);
  if (!m) return { text, replies: [] };
  const offered = m[2] === "]]" ? m[1].split("|").map((r) => r.trim()) : [];
  return { text: text.slice(0, m.index).trimEnd(), replies: [...new Set(offered)].filter((r) => r && r.length <= MAX_LENGTH).slice(0, MAX_REPLIES) };
}

interface Item {
  id: number;
  kind: string;
  text: string;
}

/** The replies the agent is waiting for: only those of the very last message count. */
export function pendingReplies(items: Item[]): string[] {
  const last = items.at(-1);
  return last?.kind === "agent" ? splitAnswer(last.text).replies : [];
}

const MAX_VERSIONS = 3;

/** `<brand>/<campaign>/<version>` of the versions an answer links to; none when it lists more than a few. */
export function linkedVersions(text: string): string[] {
  const all = [...new Set([...text.matchAll(/\]\(\/r\/([a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9-]*\/v\d[a-z0-9-]*)\/?\)/g)].map((m) => m[1]))];
  return all.length <= MAX_VERSIONS ? all : [];
}

/** Per finished turn, the id of its last answer: that one says what was made. */
export function lastAnswers(items: Item[], working: boolean): Set<number> {
  const ids = new Set<number>();
  let answer: number | null = null;
  for (const i of items) {
    if (i.kind === "agent") answer = i.id;
    else if (i.kind === "user") {
      if (answer !== null) ids.add(answer);
      answer = null;
    }
  }
  if (answer !== null && !working) ids.add(answer);
  return ids;
}
