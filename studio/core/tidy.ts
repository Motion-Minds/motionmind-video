// Keeping the galleries tidy: pinned versions, and a trash that deleted versions can come back from.
//
// Only the Studio's buttons use this. There is no CLI command for it on purpose: the agent chat may run every
// `motionmind` command without asking (core/agent.ts), and deleting a version is for a person to decide.
import fs from "node:fs";
import path from "node:path";
import { EDIT_LOCK, readLock } from "./hyperframes.ts";
import type { Result } from "./runs.ts";
import { isDir, isFile, listDirs, parseCampaign, stamp, TRASH, trashName, UserError, writeAtomic, type RegistryRun, type Store } from "./store.ts";

export interface VersionRef {
  campaign: string;
  version: string;
}

export interface TrashItem extends VersionRef {
  id: string;
  title: string;
  deleted_at: string;
}

interface TrashRecord extends VersionRef {
  deleted_at: string;
  pinned: boolean;
  /** The registry entry and its place in the list; null when the version was never logged. */
  run: RegistryRun | null;
  index: number;
}

const RECORD = "deleted.json";

/** The version's folder, for any name the Studio lists; never a path to somewhere else. */
function locate(store: Store, ref: VersionRef): { campaign: string; rel: string; abs: string } {
  const { campaign } = parseCampaign(ref.campaign);
  if (!/^[^./\\][^/\\]*$/.test(ref.version)) throw new UserError(`'${ref.version}' is not a version.`);
  const abs = store.runDir(campaign, ref.version);
  return { campaign, rel: store.rel(abs), abs };
}

const existing = (store: Store, ref: VersionRef) => {
  const at = locate(store, ref);
  if (!isDir(at.abs)) throw new UserError(`${ref.version} of ${at.campaign} is not there any more.`);
  return at;
};

const pinsOf = (store: Store) => store.readConfig().pinned ?? [];
const withPin = (pins: string[], rel: string, on: boolean) => [...pins.filter((p) => p !== rel), ...(on ? [rel] : [])];

/** Run folders (store-relative) that stay at the top of the galleries. */
export const pinned = (store: Store): Set<string> => new Set(pinsOf(store));

export function setPinned(store: Store, ref: VersionRef, on: boolean): Result {
  const { rel } = existing(store, ref);
  store.withRegistryLock(() => store.writeConfig({ ...store.readConfig(), pinned: withPin(pinsOf(store), rel, on) }));
  return { lines: [`${ref.version} ${on ? "pinned" : "unpinned"}`] };
}

/** Move a version, with everything recorded about it, to the trash. Production is live, so it has to be taken down first. */
export function deleteVersion(store: Store, ref: VersionRef): Result & { trashId: string } {
  const { campaign, rel, abs } = existing(store, ref);
  if (readLock(path.join(abs, EDIT_LOCK))) throw new UserError(`${ref.version} is open in HyperFrames Studio. Click "Done editing" on its page first.`);
  const trashId = trashName(campaign, ref.version);
  const box = store.path(TRASH, trashId);
  let moved = false;
  const before = store.readConfig();
  try {
    store.updateRegistry((reg) => {
      const index = reg.runs.findIndex((r) => r.run_dir === rel);
      const run = reg.runs[index] ?? null;
      if (run?.stage === "production") throw new UserError(`${ref.version} is in production. Archive it first, then delete it.`);
      const config = store.readConfig();
      const record: TrashRecord = { campaign, version: ref.version, deleted_at: stamp(), pinned: pinsOf(store).includes(rel), run, index };
      fs.mkdirSync(box, { recursive: true });
      writeAtomic(path.join(box, RECORD), JSON.stringify(record, null, 2) + "\n");
      fs.renameSync(abs, path.join(box, "run"));
      moved = true;
      if (run) reg.runs.splice(index, 1);
      // The render is still in the tracked project: without this, autolog would log it again.
      const hash = run?.source?.kind === "tracked" ? run.hashes?.mp4_sha256 : null;
      store.writeConfig({
        ...config,
        pinned: withPin(config.pinned ?? [], rel, false),
        ...(hash ? { deleted_renders: [...new Set([...(config.deleted_renders ?? []), hash])] } : {}),
      });
    });
  } catch (err) {
    // The registry still has it, so the folder goes back.
    if (moved) {
      fs.renameSync(path.join(box, "run"), abs);
      store.writeConfig(before);
    }
    fs.rmSync(box, { recursive: true, force: true });
    throw err;
  }
  store.appendLog(campaign, `delete ${ref.version} · moved to ${TRASH}/${trashId}`);
  return { lines: [`${ref.version} moved to the trash.`], trashId };
}

function record(store: Store, id: string): { box: string; rec: TrashRecord } {
  const box = store.path(TRASH, id);
  // Only a name that is really in the list: an id is never used as a path before that.
  if (!listDirs(store.path(TRASH)).includes(id) || !isFile(path.join(box, RECORD))) throw new UserError("This version is not in the trash any more.");
  return { box, rec: JSON.parse(fs.readFileSync(path.join(box, RECORD), "utf8")) as TrashRecord };
}

/** Newest first. A folder without a readable record is left out rather than breaking the page. */
export function listTrash(store: Store): TrashItem[] {
  return listDirs(store.path(TRASH))
    .flatMap((id) => {
      try {
        const { rec } = record(store, id);
        return [{ id, campaign: rec.campaign, version: rec.version, title: rec.run?.title ?? rec.version, deleted_at: rec.deleted_at }];
      } catch {
        return [];
      }
    })
    .sort((a, b) => b.id.localeCompare(a.id));
}

export function restoreVersion(store: Store, id: string): Result {
  const { box, rec } = record(store, id);
  const { campaign, rel, abs } = locate(store, rec);
  const { run } = rec;
  let moved = false;
  try {
    store.updateRegistry((reg) => {
      if (fs.existsSync(abs)) throw new UserError(`${campaign} already has a ${rec.version}, so this one stays in the trash.`);
      if (run && reg.runs.some((r) => r.run_id === run.run_id)) throw new UserError(`Another version is now logged as '${run.run_id}', so this one stays in the trash.`);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.renameSync(path.join(box, "run"), abs);
      moved = true;
      if (run) reg.runs.splice(Math.max(0, rec.index), 0, run);
      const config = store.readConfig();
      const hash = run?.hashes?.mp4_sha256;
      store.writeConfig({
        ...config,
        pinned: withPin(config.pinned ?? [], rel, rec.pinned),
        ...(config.deleted_renders ? { deleted_renders: config.deleted_renders.filter((h) => h !== hash) } : {}),
      });
    });
  } catch (err) {
    if (moved) fs.renameSync(abs, path.join(box, "run"));
    throw err;
  }
  fs.rmSync(box, { recursive: true, force: true });
  store.appendLog(campaign, `restore ${rec.version} · from the trash`);
  return { lines: [`${rec.version} is back in ${campaign}.`], href: `/r/${campaign}/${rec.version}` };
}

/** Delete one item of the trash for good. */
export function purgeVersion(store: Store, id: string): Result {
  const { box, rec } = record(store, id);
  fs.rmSync(box, { recursive: true, force: true });
  store.appendLog(rec.campaign, `delete ${rec.version} · for good`);
  return { lines: [`${rec.version} is deleted for good.`] };
}
