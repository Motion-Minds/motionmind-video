import { AskButton } from "@/components/AskButton";
import Link from "next/link";
import { ImportForm, InitForm, TrackForm } from "@/components/ActionForms";
import { AutologNotice } from "@/components/AutologStatus";
import { autologStatus } from "@/core/store";
import { aspectOf, listBrands, listCampaigns, store } from "@/lib/hub";

export const dynamic = "force-dynamic";

type Mode = "track" | "create" | "import";

/** For people who bring or build a project themselves (the agent box is the usual way), in plain language first; the CLI equivalent and exact file effects sit behind "What happens exactly". */
const MODES: { id: Mode; title: string; when: string; does: string }[] = [
  {
    id: "track",
    title: "Track a folder you already work in",
    when: "You edit in HyperFrames Studio or another editor and want to keep doing that.",
    does: "Every new render in that folder is saved here as a new version automatically.",
  },
  {
    id: "import",
    title: "Copy in an existing project",
    when: "You have a HyperFrames project elsewhere and want to continue it here.",
    does: "Copies it in once; the original folder is left as it is.",
  },
  {
    id: "create",
    title: "Start empty",
    when: "You want to build the video yourself, or have the agent fill an empty project.",
    does: "Creates a blank HyperFrames project. Nothing is copied from earlier versions.",
  },
];

export default async function NewRunPage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string; brand?: string; campaign?: string }>;
}) {
  const q = await searchParams;
  const campaigns = listCampaigns();
  const brands = listBrands();
  const names = [...new Set(campaigns.map((c) => c.campaign))];
  const next = Object.fromEntries(campaigns.map((c) => [`${c.brand}/${c.campaign}`, c.nextVersion]));
  // A new version usually keeps the campaign's format.
  const latest = campaigns.find((c) => c.brand === q.brand && c.campaign === q.campaign)?.runs.find((r) => r.kind !== "empty");
  const resolution = { "16:9": "landscape", "1:1": "square" }[(latest && aspectOf(latest)) ?? ""];
  const mode: Mode | null = MODES.find((m) => m.id === q.mode)?.id ?? null;
  const hrefFor = (id: Mode) => {
    const p = new URLSearchParams({ mode: id });
    for (const k of ["brand", "campaign"] as const) if (q[k]) p.set(k, q[k]!);
    return `/new?${p}`;
  };
  const current = MODES.find((m) => m.id === mode) ?? null;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Use your own project</h1>
          <p className="lead">
            {q.brand && q.campaign ? (
              <>
                For <span className="mono">{q.brand}/{q.campaign}</span>.{" "}
              </>
            ) : null}
            {current ? "Not the right option? Pick another one below." : "How should it get into MotionMind?"} Or{" "}
            <AskButton className="link">
              let your agent make the video
            </AskButton>
            .
          </p>
        </div>
      </div>

      <nav className="choice-grid" aria-label="Ways to add a version">
        {MODES.map((m) => (
          <Link key={m.id} href={hrefFor(m.id)} scroll={false} className={`choice ${mode === m.id ? "on" : ""}`} aria-current={mode === m.id ? "page" : undefined}>
            <b>{m.title}</b>
            <span>{m.when}</span>
            <span className="choice-does">{m.does}</span>
          </Link>
        ))}
      </nav>

      {mode === "track" && (
        <section className="panel section">
          <h2>Track a folder you already work in</h2>
          <Details>
            <code>motionmind track</code>: while <code>motionmind ui</code> or <code>motionmind watch</code> is running, every new file in a HyperFrames
            project&rsquo;s <code>renders/</code> (or every new <code>.mp4</code> in an export folder) is copied along with a project snapshot, measured
            (resolution, duration, LUFS) and logged as a new version with stage <code>staging</code>. The project folder is left untouched.
          </Details>
          <AutologNotice initial={{ ...autologStatus(store), tracked: store.readConfig().tracked.length }} />
          <TrackForm brands={brands} campaigns={names} brand={q.brand} campaign={q.campaign} />
        </section>
      )}
      {mode === "create" && (
        <section className="panel section">
          <h2>Start empty</h2>
          <Details>
            <code>motionmind init</code>: creates the campaign memory (TASTE/PROGRESS/LOG/plan/design.html) if missing, the{" "}
            <code>runs/v&lt;N&gt;-&lt;name&gt;/</code> folder, and a HyperFrames project in <code>src/</code>. Existing versions are never overwritten. Brand logo and fonts are copied to <code>src/assets/brand/</code>.
          </Details>
          <InitForm brands={brands} campaigns={names} brand={q.brand} campaign={q.campaign} next={next} resolution={resolution} />
        </section>
      )}
      {mode === "import" && (
        <section className="panel section">
          <h2>Copy in an existing project</h2>
          <Details>
            <code>motionmind import</code> copies an existing project (e.g. from the HyperFrames desktop app or <code>npx hyperframes init</code>) into{" "}
            <code>runs/&lt;version&gt;/src/</code> once, to continue in the store. The source folder is left untouched; <code>node_modules/</code>,{" "}
            <code>renders/</code> and caches are skipped.
          </Details>
          <ImportForm brands={brands} campaigns={names} brand={q.brand} campaign={q.campaign} next={next} />
        </section>
      )}
    </>
  );
}

function Details({ children }: { children: React.ReactNode }) {
  return (
    <details className="how">
      <summary className="small">What happens exactly</summary>
      <p className="muted small">{children}</p>
    </details>
  );
}
