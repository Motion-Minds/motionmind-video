// Whether a `motionmind ui` / `motionmind watch` loop is logging new renders of tracked projects right now.
import { autologStatus } from "@/core/store";
import { store } from "@/lib/hub";

export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({ ...autologStatus(store), tracked: store.readConfig().tracked.length });
}
