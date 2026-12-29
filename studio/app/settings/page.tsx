import Link from "next/link";
import { Computer, Connections, Preferences, ProtectedFolders, SoundLibrary } from "@/components/Settings";
import { chatExposed, installedAgents } from "@/core/agent";
import { readSettings } from "@/core/settings";
import { autologStatus } from "@/core/store";
import { listTrash } from "@/core/tidy";
import { STORE_ROOT, store } from "@/lib/hub";

export const dynamic = "force-dynamic";
export const metadata = { title: "Settings" };

export default function SettingsPage() {
  const exposed = chatExposed();
  const settings = readSettings(store);
  const tracked = store.readConfig().tracked;
  const trash = listTrash(store).length;
  const autolog = autologStatus(store).running;
  const locked = exposed || Boolean(settings.problem);
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Settings</h1>
          <p className="lead">Your preferences, connections and this workspace.</p>
        </div>
      </div>
      <div className="settings">
        <Preferences agents={installedAgents()} exposed={exposed} />
        <Connections agents={installedAgents()} exposed={exposed} />

        <section className="panel">
          <h2>Workspace</h2>
          {settings.problem && <p className="result err" role="alert">{settings.problem}</p>}
          {exposed && <p className="muted small">These can only be changed while the Studio is not open to other computers (--host).</p>}
          <dl className="kv">
            <dt>Folder</dt>
            <dd className="mono small">{STORE_ROOT}</dd>
            <dt>Trash</dt>
            <dd><Link className="link" href="/trash">{trash ? `${trash} deleted version${trash === 1 ? "" : "s"}` : "Empty"}</Link></dd>
            <dt>Tracked projects</dt>
            <dd>
              {tracked.length
                ? tracked.map((t) => <div key={t.campaign}><Link className="link" href={`/c/${t.campaign}`}>{t.campaign}</Link> <span className="mono small">{t.dir}</span></div>)
                : <>None. Track one on its <Link className="link" href="/campaigns">campaign&apos;s page</Link>.</>}
            </dd>
            {tracked.length > 0 && (<><dt>Autolog</dt><dd>{autolog ? "On: new renders become versions by themselves" : "Off: start it with motionmind ui"}</dd></>)}
          </dl>
          <SoundLibrary sounds={settings.sounds} locked={locked} />
          <ProtectedFolders folders={settings.protected} locked={locked} />
        </section>

        <Computer />
      </div>
    </>
  );
}
