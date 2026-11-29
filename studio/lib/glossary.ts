// Plain-language definitions for the Studio's few technical terms, shown in <Term> tooltips (no node imports: shared).
import { QA_LUFS, QA_LUFS_TOLERANCE, QA_TRUE_PEAK_MAX } from "@/core/qa";

export const GLOSSARY = {
  lufs: `How loud the video sounds overall (LUFS = Loudness Units relative to Full Scale). Social platforms target about ${QA_LUFS}; MotionMind accepts ${QA_LUFS} ±${QA_LUFS_TOLERANCE}. Lower numbers are quieter.`,
  truePeak: `The loudest single moment of the audio (in dBFS). Above ${QA_TRUE_PEAK_MAX} dBFS it can distort after upload, so production requires ≤ ${QA_TRUE_PEAK_MAX}.`,
  qa: `Quality check on the audio: overall loudness ${QA_LUFS} ±${QA_LUFS_TOLERANCE} LUFS and true peak ≤ ${QA_TRUE_PEAK_MAX} dBFS. A version must pass it to go to production, unless forced.`,
  staging: "Work in progress: the version can still be re-rendered and changed. New versions start here.",
  production: "The version that is live or posted. Its video is frozen: re-rendering it needs a new version (or --force in the CLI).",
  archived: "Kept for reference but no longer in use. Its video is frozen, like production.",
  unlogged: "Not logged yet: the file exists, but it has not been measured and has no stage. Log it from its version page.",
  log: "Logging measures the version (resolution, duration, loudness, file hash) and gives it a stage, so it shows up in the lists, filters and Compare.",
  autolog: "While the Studio (motionmind ui) or motionmind watch runs, every new render in a tracked folder is logged automatically as a new staging version.",
  contactSheet: "One image with a frame from every few seconds of the video, to see the whole edit at a glance.",
  safeArea: "Bands at the top and bottom where platform UI (captions, buttons) covers the video; keep text out of them.",
} as const;

export type GlossaryKey = keyof typeof GLOSSARY;

export const STAGE_TERM: Record<string, GlossaryKey> = { production: "production", staging: "staging", archived: "archived", unlogged: "unlogged" };
