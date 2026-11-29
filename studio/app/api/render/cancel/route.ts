// Stops a render started from the Studio. A route, not a server action: Next runs server actions one at a time,
// so a cancel action would wait for the very render it is meant to stop. POSTs are origin-checked by proxy.ts.
import { cancelRender, renderKey } from "@/lib/renders";

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { brand?: unknown; campaign?: unknown; version?: unknown } | null;
  const key = renderKey(String(body?.brand ?? ""), String(body?.campaign ?? ""), String(body?.version ?? ""));
  if (!key) return Response.json({ ok: false, message: "Unknown render target." }, { status: 400 });
  return cancelRender(key) ? Response.json({ ok: true }) : Response.json({ ok: false, message: "No render is running for this version." }, { status: 404 });
}
