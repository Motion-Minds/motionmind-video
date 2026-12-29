// Files attached in the chat panel: POST adds the next part of one, DELETE takes one off again before it is sent.
// Described in a header because the body is the file itself. Both are origin-checked by proxy.ts.
import { chatExposed } from "@/core/agent";
import { UserError } from "@/core/store";
import { addPart, removeUpload } from "@/core/uploads";
import { store } from "@/lib/hub";

export const dynamic = "force-dynamic";

const refuse = (message: string, status: number) => Response.json({ ok: false, message }, { status });

function described(req: Request): { name?: unknown; size?: unknown; offset?: unknown; file?: unknown; modified?: unknown } {
  try {
    return Object(JSON.parse(decodeURIComponent(req.headers.get("x-upload") ?? "")));
  } catch {
    return {};
  }
}

async function answer(work: () => unknown) {
  if (chatExposed()) return refuse("The chat is off on this Studio.", 403);
  try {
    return Response.json({ ok: true, ...Object(await work()) });
  } catch (err) {
    if (err instanceof UserError) return refuse(err.message, 409);
    throw err;
  }
}

export const POST = (req: Request) =>
  answer(async () => {
    const { name, size, offset, file, modified } = described(req);
    return addPart(store, { name, size, offset, file, modified, data: new Uint8Array(await req.arrayBuffer()) });
  });

export const DELETE = (req: Request) => answer(() => removeUpload(store, described(req).file));
