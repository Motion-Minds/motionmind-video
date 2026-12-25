// Whether each installed agent is signed in: { claude: "in", codex: "out" }. Nothing else its CLI says leaves the server.
import { chatExposed, installedAgents, signInState, type AgentId } from "@/core/agent";
import type { SignIn } from "@/core/sign-in";

export const dynamic = "force-dynamic";

const KEEP_MS = 5 * 60_000;
/** One question at a time per agent. Only "in" is kept, so signing in shows at the next look. */
const latest = new Map<AgentId, { at: number; state: Promise<SignIn> }>();

async function state(id: AgentId, fresh: boolean): Promise<SignIn> {
  const known = latest.get(id);
  if (known && !fresh && Date.now() - known.at < KEEP_MS) return known.state;
  const entry = { at: Date.now(), state: signInState(id) };
  latest.set(id, entry);
  const found = await entry.state;
  if (found !== "in" && latest.get(id) === entry) latest.delete(id);
  return found;
}

export async function GET(req: Request) {
  if (chatExposed()) return Response.json({ message: "The chat is off on this Studio." }, { status: 403 });
  const fresh = new URL(req.url).searchParams.has("fresh");
  return Response.json(Object.fromEntries(await Promise.all(installedAgents().map(async (a) => [a.id, await state(a.id, fresh)] as const))));
}
