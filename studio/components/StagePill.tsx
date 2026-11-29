import { GLOSSARY } from "@/lib/glossary";
import type { Stage } from "@/lib/hub";

const LABEL: Record<Stage | "unlogged", string> = { production: "★ production", staging: "staging", archived: "archived", unlogged: "not logged" };

export function StagePill({ stage }: { stage: Stage | null }) {
  const key = stage ?? "unlogged";
  return (
    <span className={`pill stage-${key}`} title={GLOSSARY[key]}>
      {LABEL[key]}
    </span>
  );
}
