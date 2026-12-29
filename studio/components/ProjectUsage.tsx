import Link from "next/link";
import { stamp, type Store } from "@/core/store";
import { readClips, readUsage, sumClips, sumUsage } from "@/core/usage";
import { clipLine, usageLine } from "@/lib/usage";

const AGENTS = { claude: "Claude Code", codex: "Codex" } as const;
const SHOWN = 100;

/** What one project used: the totals, and every message and AI clip behind them. */
export function ProjectUsage({ store, project }: { store: Store; project: string }) {
  const turns = readUsage(store).filter((e) => e.projects.includes(project));
  const clips = readClips(store).filter((c) => c.project === project);
  const version = (v: string) => <Link key={v} href={`/r/${project}/${v}`}>{v}</Link>;
  const history = [
    ...turns.map((e) => ({
      at: e.at,
      what: `Message to ${AGENTS[e.agent]}`,
      versions: e.versions.filter((v) => v.startsWith(`${project}/`)).map((v) => v.split("/")[2]),
      used: usageLine(e),
    })),
    ...clips.map((c) => ({ at: c.at, what: c.model ?? "AI clip", versions: c.version ? [c.version] : [], used: clipLine(c) })),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const total = sumClips(clips);

  return (
    <section className="panel section">
      <h2>Usage</h2>
      {history.length === 0 ? (
        <p className="muted">Nothing recorded yet. Chat messages about this project and AI clips saved in it are added by themselves.</p>
      ) : (
        <>
          <dl className="kv">
            {(["claude", "codex"] as const).map((id) => {
              const mine = turns.filter((e) => e.agent === id);
              return mine.length > 0 && (
                <div key={id} style={{ display: "contents" }}>
                  <dt>{AGENTS[id]}</dt>
                  <dd>{mine.length} message{mine.length === 1 ? "" : "s"} · {usageLine(sumUsage(mine))}</dd>
                </div>
              );
            })}
            {total.clips > 0 && (
              <>
                <dt>AI clips</dt>
                <dd>{total.clips} made · {clipLine(total)}</dd>
              </>
            )}
          </dl>
          <details style={{ marginTop: 14 }}>
            <summary>History</summary>
            <div className="table-scroll">
              <table className="diff-table">
                <thead>
                  <tr><th>When</th><th>What</th><th>Version</th><th>Used</th></tr>
                </thead>
                <tbody>
                  {history.slice(0, SHOWN).map((h, i) => (
                    <tr key={i}>
                      <td>{stamp(new Date(h.at))}</td>
                      <td>{h.what}</td>
                      <td>{h.versions.length ? h.versions.flatMap((v, n) => (n ? [", ", version(v)] : [version(v)])) : "—"}</td>
                      <td>{h.used}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {history.length > SHOWN && <p className="muted small">The latest {SHOWN} of {history.length}. The totals include all of them.</p>}
          </details>
          <p className="muted small">
            A clip without a version was not saved, or deleted since. The dollar figure of an agent is what its tokens would cost through the API; with a
            subscription you do not pay it. <Link href="/usage">All projects</Link>
          </p>
        </>
      )}
    </section>
  );
}
