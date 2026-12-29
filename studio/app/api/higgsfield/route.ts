// The Higgsfield page's connection to the CLI. Route handlers, not server actions: those run one at a time, and a download takes
// a while. POSTs are origin-checked by proxy.ts. Like the chat, it is off when other computers can reach the Studio: it uses the
// owner's subscription.
import { chatExposed } from "@/core/agent";
import { account, generate, model, models, price, recent, save, spending } from "@/core/higgsfield";
import type { HfValues } from "@/core/higgsfield-form";
import { UserError } from "@/core/store";
import { store } from "@/lib/hub";

export const dynamic = "force-dynamic";

const refuse = (message: string, status: number) => Response.json({ message }, { status });

async function answer(fn: () => Promise<unknown>): Promise<Response> {
  if (chatExposed()) return refuse("Higgsfield is off because this Studio can be reached from other computers (--host).", 403);
  try {
    return Response.json(await fn());
  } catch (err) {
    if (err instanceof UserError) return refuse(err.message, 409);
    throw err;
  }
}

export function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  return answer(async () => {
    if (q.has("model")) return model(q.get("model"));
    if (q.has("models")) return models();
    if (q.has("jobs")) return recent(store);
    if (q.has("spent")) return spending();
    return account();
  });
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const values: HfValues = Object.fromEntries(Object.entries((body?.values ?? {}) as Record<string, unknown>).map(([k, v]) => [k, String(v ?? "")]));
  return answer(async () => {
    if (body?.action === "price") return { credits: await price({ model: body.model, values }) };
    if (body?.action === "generate") return generate(store, { model: body.model, values, credits: body.credits, campaign: String(body.campaign ?? "") });
    if (body?.action === "save") return { href: (await save(store, { job: body.job, campaign: String(body.campaign ?? "") })).href };
    throw new UserError("Unknown action.");
  });
}
