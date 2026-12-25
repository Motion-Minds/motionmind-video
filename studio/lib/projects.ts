// The projects (campaigns) someone can pick to go on with in the agent window. No node imports: also used in the browser.
export interface Project {
  /** `<brand>/<campaign>` */
  campaign: string;
  /** Number of the next version. */
  next: number;
  /** The newest version with a video or images; null while there is none. */
  from: string | null;
  title: string | null;
  versions: number;
  changedMs: number;
  mp4Url: string | null;
  imageUrl: string | null;
}

/** Every word has to be somewhere in the name, the latest version or its title. */
export function findProjects(projects: Project[], query: string): Project[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return projects.filter((p) => {
    const text = `${p.campaign} ${p.from ?? ""} ${p.title ?? ""}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

/** Without the brand, which is in the tooltip and in the full list. */
export const shortName = (p: Pick<Project, "campaign">): string => p.campaign.split("/")[1] ?? p.campaign;
/** "v4" of "v4-warm-ending" */
export const shortVersion = (version: string): string => /^v\d+/.exec(version)?.[0] ?? version;
