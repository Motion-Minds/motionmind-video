import { AskField } from "@/components/AskButton";
import { Ready } from "@/components/Ready";
import { RunsGallery } from "@/components/RunsGallery";
import { galleryCards } from "@/lib/cards";
import { listTrash } from "@/core/tidy";
import { listRuns, store } from "@/lib/hub";

export const dynamic = "force-dynamic";

/** Home: the way to your agent on top, everything made so far below it. */
export default function HomePage() {
  return (
    <>
      <section className="ask-hero" data-tour="ask">
        <h1>What do you want to make?</h1>
        <AskField />
      </section>
      <Ready />

      <section className="section">
        <h2>All versions</h2>
        <RunsGallery runs={galleryCards(listRuns())} overview trash={listTrash(store).length} showAgent />
      </section>
    </>
  );
}
