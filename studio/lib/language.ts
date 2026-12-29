// The language agents answer in, chosen on the Settings page. For messages the Studio writes in English by itself; to what a person
// wrote, agents answer in that person's language already.
export const LANGUAGES = [
  ["English", "English"], ["Indonesian", "Bahasa Indonesia"], ["Malay", "Bahasa Melayu"], ["Spanish", "Español"], ["Portuguese", "Português"], ["French", "Français"],
  ["German", "Deutsch"], ["Japanese", "日本語"], ["Korean", "한국어"], ["Chinese", "中文"], ["Arabic", "العربية"], ["Hindi", "हिन्दी"],
] as const;

/** A sentence to end a message with; empty when nothing (known) was chosen. */
export const answerIn = (language: string | null | undefined): string => (LANGUAGES.some(([id]) => id === language) ? `Answer in ${language}.` : "");
