// The settings of one workspace that a person changes on the Studio's Settings page. They live in motionmind.config.json, which
// can hold more than this module knows: other keys are always kept. There is no CLI command for it on purpose: the agent chat may
// run every `motionmind` command, and must not take the protection off a folder.
import fs from "node:fs";
import path from "node:path";
import type { Result } from "./runs.ts";
import { loadCatalog, sfxLibrary } from "./sfx.ts";
import { expandHome, isDir, isFile, UserError, writeAtomic, type Store } from "./store.ts";

const FILE = "motionmind.config.json";

function read(store: Store): Record<string, unknown> {
  const file = store.path(FILE);
  if (!isFile(file)) return {};
  try {
    const data: unknown = JSON.parse(fs.readFileSync(file, "utf8"));
    if (data && typeof data === "object" && !Array.isArray(data)) return data as Record<string, unknown>;
  } catch {
    /* said below */
  }
  throw new UserError(`${FILE} in the workspace is not valid JSON. Correct it in a text editor first.`);
}

const change = (store: Store, edit: (config: Record<string, unknown>) => void) =>
  store.withRegistryLock(() => {
    const config = read(store);
    edit(config);
    writeAtomic(store.path(FILE), JSON.stringify(config, null, 2) + "\n");
  });

const foldersOf = (config: Record<string, unknown>) => (Array.isArray(config.protected_repos) ? config.protected_repos.filter((p): p is string => typeof p === "string") : []);
const resolved = (p: string) => path.resolve(expandHome(p));

/** A folder typed by a person. Relative paths are refused: relative to what would be a guess. */
function folder(value: string): string {
  const typed = value.trim();
  if (!typed) throw new UserError("Enter a folder.");
  if (!path.isAbsolute(expandHome(typed))) throw new UserError("Enter the full path of the folder, e.g. ~/Projects/my-app.");
  if (!isDir(resolved(typed))) throw new UserError(`There is no folder ${resolved(typed)}.`);
  return resolved(typed);
}

export interface Settings {
  /** Why the file cannot be used; then the lists are empty. */
  problem: string | null;
  protected: { path: string; exists: boolean }[];
  sounds: {
    /** What was filled in; empty for the default. */
    configured: string;
    /** Set by MOTIONMIND_SFX, which wins from the setting. */
    fixed: boolean;
    folder: string | null;
    count: number;
    problem: string | null;
  };
}

export function readSettings(store: Store): Settings {
  let config: Record<string, unknown> = {};
  let problem: string | null = null;
  const said = (err: unknown) => {
    if (err instanceof UserError) return err.message;
    throw err;
  };
  try {
    config = read(store);
  } catch (err) {
    problem = said(err);
  }
  const sounds: Settings["sounds"] = { configured: typeof config.sfx_library === "string" ? config.sfx_library : "", fixed: Boolean(process.env.MOTIONMIND_SFX), folder: null, count: 0, problem: null };
  if (!problem) {
    try {
      sounds.folder = sfxLibrary(store);
      sounds.count = loadCatalog(sounds.folder).sounds.length;
    } catch (err) {
      sounds.problem = err instanceof SyntaxError ? "Its catalog.json is not valid JSON." : said(err);
    }
  }
  return { problem, protected: foldersOf(config).map((p) => ({ path: p, exists: isDir(resolved(p)) })), sounds };
}

/** Agents and MotionMind never write in a protected folder, or below it. */
export function protectFolder(store: Store, value: string): Result {
  const dir = folder(value);
  const root = path.resolve(store.root);
  if (root === dir || root.startsWith(dir.endsWith(path.sep) ? dir : dir + path.sep)) throw new UserError("This workspace is in that folder, so nothing could be saved any more. Protect a folder that does not contain it.");
  change(store, (config) => {
    const list = foldersOf(config);
    if (list.some((p) => resolved(p) === dir)) throw new UserError("That folder is protected already.");
    config.protected_repos = [...list, dir];
  });
  return { lines: [`${dir} is protected.`] };
}

export function unprotectFolder(store: Store, value: string): Result {
  change(store, (config) => {
    const list = foldersOf(config);
    if (!list.includes(value)) throw new UserError("That folder is not in the list any more.");
    config.protected_repos = list.filter((p) => p !== value);
  });
  return { lines: [`${value} is not protected any more.`] };
}

/** Empty: back to the default library. */
export function setSounds(store: Store, value: string): Result {
  const dir = value.trim() ? folder(value) : null;
  change(store, (config) => {
    if (dir) config.sfx_library = dir;
    else delete config.sfx_library;
  });
  return { lines: [dir ? `Sounds now come from ${dir}.` : "The default sounds are used again."] };
}
