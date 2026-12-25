// What is missing on this computer to make a video. `?part=render` asks HyperFrames, which npx may have to download first,
// so the page asks for it separately and shows the quick answers right away.
import { chatExposed } from "@/core/agent";
import { computerChecks, renderChecks, type Check } from "@/core/checks";
import { store } from "@/lib/hub";
import { needs } from "@/lib/ready";

export const dynamic = "force-dynamic";

const KEEP_MS = 10 * 60_000;
const PARTS = { computer: () => computerChecks(store), render: () => renderChecks(store.root) };
type Part = keyof typeof PARTS;
/** One run at a time per part. Only a clean result is kept, so an installed program shows up at the next look. */
const latest = new Map<Part, { at: number; checks: Promise<Check[]> }>();

async function check(part: Part): Promise<Check[]> {
  const known = latest.get(part);
  if (known && Date.now() - known.at < KEEP_MS) return known.checks;
  const entry = { at: Date.now(), checks: PARTS[part]() };
  latest.set(part, entry);
  const forget = () => latest.get(part) === entry && latest.delete(part);
  entry.checks.then((all) => all.some((c) => !c.ok) && forget(), forget);
  return entry.checks;
}

export async function GET(req: Request) {
  const part: Part = new URL(req.url).searchParams.get("part") === "render" ? "render" : "computer";
  return Response.json({ needs: needs(await check(part), { chat: !chatExposed() }) });
}
