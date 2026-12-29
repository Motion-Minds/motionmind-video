// Server side: what the "Continue in …" button of a campaign or a version can copy.
import type { ContinueProps } from "@/components/ContinueIn";
import { chatExposed, findProgram } from "@/core/agent";
import { chatText, TERMINAL_AGENTS } from "@/lib/continue";
import { STORE_ROOT } from "@/lib/hub";

/** Null when the Studio can be reached from other computers: the folder and the agents are on this one. */
export function continueProps(o: { path: string } & Parameters<typeof chatText>[0]): ContinueProps | null {
  if (chatExposed()) return null;
  return {
    agents: TERMINAL_AGENTS.filter((a) => findProgram(a.id)),
    root: STORE_ROOT,
    windows: process.platform === "win32",
    about: { campaign: o.campaign, version: o.version },
    chat: chatText(o),
    path: o.path,
  };
}
