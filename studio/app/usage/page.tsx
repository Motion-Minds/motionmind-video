import Link from "next/link";
import { HiggsfieldSpent } from "@/components/HiggsfieldSpent";
import { chatExposed } from "@/core/agent";
import { readClips, readUsage, sumClips, sumUsage, type UsageEntry } from "@/core/usage";
import { store } from "@/lib/hub";
import { clipLine, dollars, tokens } from "@/lib/usage";

export const dynamic = "force-dynamic";
export const metadata = { title: "Usage" };

const AGENTS = [["claude", "Claude Code"], ["codex", "Codex"]] as const;
const DAYS = 30;

export default function UsagePage() {
  const turns = readUsage(store);
  const since = Date.now() - DAYS * 86_400_000;
  const recent = turns.filter((e) => Date.parse(e.at) >= since);
  const runs = store.readRegistry().runs;
  const clips = runs.filter((r) => r.params.credits != null || r.params.tokens != null || r.params.cost_usd != null);
  const allClips = readClips(store);
  const last = new Map<string, string>();
  for (const [project, at] of [...turns.flatMap((e) => e.projects.map((p) => [p, e.at])), ...allClips.map((c) => [c.project, c.at])]) {
    if (!last.has(project) || Date.parse(at) > Date.parse(last.get(project)!)) last.set(project, at);
  }
  const projects = [...last]
    .sort((a, b) => Date.parse(b[1]) - Date.parse(a[1]))
    .map(([project]) => ({ project, sum: sumUsage(turns.filter((e) => e.projects.includes(project))), clips: sumClips(allClips.filter((c) => c.project === project)) }));
  const byVersion = new Map<string, UsageEntry[]>();
  for (const e of turns) for (const v of e.versions) byVersion.set(v, [...(byVersion.get(v) ?? []), e]);
  for (const r of clips) if (!byVersion.has(`${r.project}/${r.version}`)) byVersion.set(`${r.project}/${r.version}`, []);
  const versions = [...byVersion]
    .map(([ref, list]) => {
      const run = runs.find((r) => `${r.project}/${r.version}` === ref);
      return { ref, sum: sumUsage(list), params: run?.params, at: list.at(-1)?.at ?? run?.created_at ?? "" };
    })
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Usage</h1>
          <p className="lead">Tokens used by the agents in the chat, and credits spent on AI clips.</p>
        </div>
      </div>
      <section className="panel">
        <h2>Agents</h2>
        <div className="table-scroll">
          <table className="diff-table">
            <thead>
              <tr><th>Agent</th><th>Period</th><th>Messages</th><th>Input</th><th>From cache</th><th>Output</th><th>At API prices</th></tr>
            </thead>
            <tbody>
              {AGENTS.flatMap(([id, label]) =>
                ([[`Last ${DAYS} days`, recent], ["All time", turns]] as const).map(([period, list]) => {
                  const s = sumUsage(list.filter((e) => e.agent === id));
                  return (
                    <tr key={id + period}>
                      <th>{label}</th><td>{period}</td><td>{s.messages}</td><td>{tokens(s.input)}</td><td>{tokens(s.cached)}</td><td>{tokens(s.output)}</td>
                      <td>{s.cost_usd === null ? "—" : `≈ ${dollars(s.cost_usd)}`}</td>
                    </tr>
                  );
                }),
              )}
            </tbody>
          </table>
        </div>
        <p className="muted small">
          Only finished messages sent in this Studio&apos;s chat count, from the moment this page was added. Input includes what came from the cache. The dollar figure is
          what the tokens would cost through the API: with a subscription you do not pay it. Codex does not report one.
        </p>
      </section>
      <section className="panel">
        <h2>Higgsfield</h2>
        {chatExposed() ? <p className="muted">Off while the Studio can be reached from other computers.</p> : <HiggsfieldSpent />}
      </section>
      {projects.length > 0 && (
        <section className="panel">
          <h2>Per project</h2>
          <div className="table-scroll">
            <table className="diff-table">
              <thead>
                <tr><th>Project</th><th>Messages</th><th>Agent tokens</th><th>At API prices</th><th>AI clips</th><th>Used by clips</th></tr>
              </thead>
              <tbody>
                {projects.map(({ project, sum, clips: c }) => (
                  <tr key={project}>
                    <td><Link href={`/c/${project}`}>{project}</Link></td>
                    <td>{sum.messages}</td>
                    <td>{sum.messages ? tokens(sum.input + sum.output) : "—"}</td>
                    <td>{sum.cost_usd === null ? "—" : `≈ ${dollars(sum.cost_usd)}`}</td>
                    <td>{c.clips}</td>
                    <td>{c.clips ? clipLine(c) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      <section className="panel">
        <h2>Per version</h2>
        {versions.length ? (
          <div className="table-scroll">
            <table className="diff-table">
              <thead>
                <tr><th>Version</th><th>Agent tokens</th><th>At API prices</th><th>Clip model</th><th>Clip credits</th><th>Clip tokens</th><th>Clip cost</th></tr>
              </thead>
              <tbody>
                {versions.map(({ ref, sum, params }) => (
                  <tr key={ref}>
                    <td><Link href={`/r/${ref}`}>{ref}</Link></td>
                    <td>{sum.messages ? tokens(sum.input + sum.output) : "—"}</td>
                    <td>{sum.cost_usd === null ? "—" : `≈ ${dollars(sum.cost_usd)}`}</td>
                    <td>{params?.model ?? "—"}</td>
                    <td>{params?.credits ?? "—"}</td>
                    <td>{params?.tokens != null ? tokens(params.tokens) : "—"}</td>
                    <td>{params?.cost_usd != null ? dollars(params.cost_usd) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted">Nothing yet. It fills up as you make versions with the agent or save AI clips.</p>
        )}
        <p className="muted small">A message that made several versions counts for each of them, so these columns can add up to more than the totals above.</p>
      </section>
    </>
  );
}
