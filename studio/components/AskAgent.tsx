import { chatExposed, installedAgents } from "@/core/agent";
import { AgentBox, ProjectLinks, type PageAsk } from "./AgentBox";

/** The agent box on a page, with what the server knows about this computer. `ways` adds the links for people who bring their own project. */
export function AskAgent({ ask, notes, ways }: { ask: PageAsk; notes?: { count: number; text: string } | null; ways?: { brand?: string; campaign?: string } }) {
  return (
    <>
      <AgentBox ask={ask} notes={notes} agents={installedAgents()} exposed={chatExposed()} />
      {ways && <ProjectLinks {...ways} />}
    </>
  );
}
