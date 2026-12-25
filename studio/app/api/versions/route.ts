// Cards for the versions an answer in the chat links to: `?v=<brand>/<campaign>/<version>`, repeated. Unknown ones and those
// without a video or image yet are left out.
import { SLUG, VERSION } from "@/core/store";
import { toCard } from "@/lib/cards";
import { getRun } from "@/lib/hub";

export const dynamic = "force-dynamic";

const MAX = 5;

export function GET(req: Request) {
  const cards = new URL(req.url).searchParams.getAll("v").slice(0, MAX).flatMap((name) => {
    const [brand, campaign, version, ...more] = name.split("/");
    if (more.length || !SLUG.test(brand) || !SLUG.test(campaign ?? "") || !VERSION.test(version ?? "")) return [];
    const run = getRun(brand, campaign, version);
    return run && run.kind !== "empty" ? [toCard(run)] : [];
  });
  return Response.json({ cards });
}
