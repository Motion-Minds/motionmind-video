import type { Metadata } from "next";
import { AgentPanel } from "@/components/AgentPanel";
import { FlashToast } from "@/components/FlashToast";
import { Sidebar } from "@/components/Sidebar";
import { Tour } from "@/components/Tour";
import type { Category } from "@/lib/categories";
import { chatExposed, installedAgents } from "@/core/agent";
import { autologStatus } from "@/core/store";
import { chatRunning, chatWaiting } from "@/lib/agent-chat";
import { listCampaigns, store } from "@/lib/hub";
import { pickExample, tourSteps } from "@/lib/tour";
import "./globals.css";

export const metadata: Metadata = {
  title: "MotionMind Studio",
  description: "Version tracking, campaign memory and render review for the MotionMind hub.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const campaigns = listCampaigns();
  const runs = campaigns.flatMap((c) => c.runs).filter((r) => r.kind !== "empty");
  const runCategories: Record<string, Category> = {};
  for (const r of runs) runCategories[`/r/${r.brand}/${r.campaign}/${r.version}`] = r.kind as Category;
  const tracked = store.readConfig().tracked.length;
  const videos = runs.filter((r) => r.kind === "video").length;
  const example = pickExample(runs);
  const tour = tourSteps({
    example: example && { href: `/r/${example.brand}/${example.campaign}/${example.version}`, dir: example.dir, video: example.kind === "video", logged: Boolean(example.registry) },
    videos,
    tracked,
  });
  return (
    <html lang="en">
      <body>
        <div className="shell">
          <Sidebar
            counts={{
              video: videos,
              image: runs.filter((r) => r.kind === "image").length,
              all: runs.length,
              campaigns: campaigns.length,
            }}
            runCategories={runCategories}
            autolog={{ ...autologStatus(store), tracked }}
          />
          <main>{children}</main>
          <AgentPanel agents={installedAgents()} exposed={chatExposed()} active={chatRunning() || chatWaiting()} />
          <FlashToast />
          <Tour steps={tour} />
        </div>
      </body>
    </html>
  );
}
