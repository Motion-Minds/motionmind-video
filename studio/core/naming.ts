// Version names. No Node imports: the Studio's forms show the name while it is typed.

/** `v<n>-<name>` from what a person typed: spaces become hyphens, a number typed in front ("v1-summer") is dropped. */
export function versionName(n: number, name: string): string {
  const slug = name
    .toLowerCase()
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/^v\d+(-|$)/, "")
    .replace(/^-+|-+$/g, "");
  return slug ? `v${n}-${slug}` : `v${n}`;
}
