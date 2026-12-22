// Saved conversations for the chat panel's history, newest first.
import { chatExposed } from "@/core/agent";
import { listChats } from "@/core/chats";
import { store } from "@/lib/hub";

export const dynamic = "force-dynamic";

export function GET() {
  if (chatExposed()) return Response.json({ ok: false, message: "The chat is off on this Studio." }, { status: 403 });
  return Response.json(listChats(store));
}
