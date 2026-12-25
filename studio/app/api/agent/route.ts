// The chat panel's connection to the agent: GET streams the conversation, POST sends, stops, or changes to another one. Route handlers,
// not server actions: those run one at a time, and a turn can take minutes. POSTs are origin-checked by proxy.ts.
import { chatExposed } from "@/core/agent";
import { UserError } from "@/core/store";
import { newChat, openChat, removeChat, sendMessage, stopTurn, subscribe } from "@/lib/agent-chat";
import { store } from "@/lib/hub";

export const dynamic = "force-dynamic";

const refuse = (message: string, status: number) => Response.json({ ok: false, message }, { status });

/** Server-sent events; the browser reconnects by itself and gets the whole conversation again. */
export function GET(req: Request) {
  if (chatExposed()) return refuse("The chat is off on this Studio.", 403);
  const encoder = new TextEncoder();
  let stop = () => {};
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const write = (text: string) => {
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          stop(); // the page is gone
        }
      };
      const unsubscribe = subscribe((update) => write(`data: ${JSON.stringify(update)}\n\n`));
      const beat = setInterval(() => write(":\n\n"), 20_000);
      stop = () => {
        clearInterval(beat);
        unsubscribe();
      };
      req.signal.addEventListener("abort", () => stop());
    },
    cancel: () => stop(),
  });
  return new Response(body, { headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform" } });
}

export async function POST(req: Request) {
  if (chatExposed()) return refuse("The chat is off on this Studio.", 403);
  const body = (await req.json().catch(() => null)) as { action?: unknown; text?: unknown; mode?: unknown; agent?: unknown; page?: unknown; files?: unknown; fresh?: unknown; id?: unknown } | null;
  try {
    if (body?.action === "send") void sendMessage(store, { text: body.text, mode: body.mode, agent: body.agent, page: body.page, files: body.files, fresh: body.fresh }).finished;
    else if (body?.action === "stop") stopTurn();
    else if (body?.action === "new") newChat();
    else if (body?.action === "open") openChat(store, body.id);
    else if (body?.action === "delete") removeChat(store, body.id);
    else return refuse("Unknown action.", 400);
    return Response.json({ ok: true });
  } catch (err) {
    if (err instanceof UserError) return refuse(err.message, 409);
    throw err;
  }
}
