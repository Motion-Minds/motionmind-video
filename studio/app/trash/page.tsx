import Link from "next/link";
import { TrashList } from "@/components/TrashList";
import { listTrash } from "@/core/tidy";
import { store } from "@/lib/hub";

export const dynamic = "force-dynamic";

export default function TrashPage() {
  const items = listTrash(store);
  return (
    <>
      <div className="crumbs">
        <Link href="/">All versions</Link> / Trash
      </div>
      <div className="page-head">
        <div>
          <h1>Trash</h1>
          <p className="lead">Versions you deleted. They keep taking up space on this computer until you delete them for good.</p>
        </div>
      </div>
      {items.length ? <TrashList items={items} /> : <div className="empty">The trash is empty.</div>}
    </>
  );
}
