// What can be attached to a chat message (no imports: also used by the Studio's client components).

const KINDS = {
  image: ["png", "jpg", "jpeg", "webp", "gif", "svg"],
  video: ["mp4", "mov", "webm", "m4v"],
  audio: ["mp3", "wav", "m4a", "aac", "ogg", "flac", "aif", "aiff"],
  file: ["pdf", "txt", "md", "csv", "json", "srt", "vtt", "otf", "ttf", "woff", "woff2"],
} as const;
export type AttachmentKind = keyof typeof KINDS;

export const UPLOADS = "shared/uploads";
export const MAX_FILES = 10;
export const MAX_FILE_BYTES = 2 * 1024 ** 3;
/** Files arrive in parts: Next holds a request body in memory and silently cuts it off at 10 MB. */
export const PART_BYTES = 8 * 1024 ** 2;

export const extensionOf = (name: string) => /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase() ?? "";

/** Null when files of this type cannot be attached. */
export function attachmentKind(name: string): AttachmentKind | null {
  const ext = extensionOf(name);
  return (Object.keys(KINDS) as AttachmentKind[]).find((k) => (KINDS[k] as readonly string[]).includes(ext)) ?? null;
}

export const ACCEPT = Object.values(KINDS).flat().map((e) => `.${e}`).join(",");

/** Why a file cannot be attached, or null. */
export function attachmentProblem(name: string, size: number): string | null {
  const ext = extensionOf(name);
  if (ext === "heic" || ext === "heif") return `“${name}” is an iPhone photo (HEIC), which videos cannot use. Export it as JPG or PNG first.`;
  if (!attachmentKind(name)) return `“${name}” cannot be attached. Images, video, audio, fonts, PDF and text files can.`;
  if (!Number.isSafeInteger(size) || size <= 0) return `“${name}” is empty.`;
  if (size > MAX_FILE_BYTES) return `“${name}” is larger than 2 GB.`;
  return null;
}
