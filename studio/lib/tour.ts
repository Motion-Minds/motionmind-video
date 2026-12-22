// The Studio's guided tour: which steps a workspace gets and where the card goes. Pure module, shared by the layout,
// components/Tour.tsx and unit tests.

/** Languages of the tour only; the rest of the Studio is in English. */
export const TOUR_LANGS = ["en", "id"] as const;
export type TourLang = (typeof TOUR_LANGS)[number];

export interface TourText {
  title: string;
  body: string;
}

export interface TourStep {
  text: Record<TourLang, TourText>;
  /** Page the step is shown on; left out for things that are on every page (sidebar). */
  path?: string;
  /** Element with this `data-tour` value; left out for a centred card. */
  target?: string;
}

/** The tour's own buttons and its first-visit offer. */
export const TOUR_UI: Record<TourLang, { language: string; offerLead: string; offer: string; start: string; decline: string; skip: string; back: string; next: string; done: string; count: (n: number, total: number) => string }> = {
  en: {
    language: "Tour language",
    offerLead: "New here?",
    offer: "Take a one-minute tour of the Studio.",
    start: "Start tour",
    decline: "No thanks",
    skip: "Skip tour",
    back: "Back",
    next: "Next",
    done: "Done",
    count: (n, total) => `${n} of ${total}`,
  },
  id: {
    language: "Bahasa tur",
    offerLead: "Baru di sini?",
    offer: "Ikuti tur Studio, sekitar satu menit.",
    start: "Mulai tur",
    decline: "Tidak, terima kasih",
    skip: "Lewati tur",
    back: "Kembali",
    next: "Lanjut",
    done: "Selesai",
    count: (n, total) => `${n} dari ${total}`,
  },
};

/** The language picked before, else Indonesian for browsers set to it, else English. */
export const tourLang = (saved: string | null, browser: string): TourLang =>
  TOUR_LANGS.find((l) => l === saved) ?? (/^id\b/i.test(browser) ? "id" : "en");

export interface TourContext {
  /** A version to show the version page with; null while the workspace has no output. */
  example: { href: string; dir: string; video: boolean; logged: boolean } | null;
  /** Versions with a video: Compare needs two. */
  videos: number;
  /** Tracked projects: the autolog badge is hidden without any. */
  tracked: number;
}

/** Steps that would point at something this workspace does not have yet are left out. */
export function tourSteps({ example, videos, tracked }: TourContext): TourStep[] {
  // Indonesian text keeps the Studio's English labels in quotes, so they can be found on the page.
  const steps: (TourStep | false | null | undefined)[] = [
    {
      text: {
        en: {
          title: "Welcome to MotionMind Studio",
          body: "Every render you or your AI agent makes becomes a version you can watch, review and compare. This tour shows where things are; nothing in your workspace is changed.",
        },
        id: {
          title: "Selamat datang di MotionMind Studio",
          body: "Setiap render buatanmu atau agen AI-mu menjadi satu versi yang bisa ditonton, direview, dan dibandingkan. Tur ini menunjukkan letak fiturnya; isi workspace-mu tidak diubah.",
        },
      },
      path: "/",
    },
    {
      text: {
        en: { title: "Add a version", body: "Three ways in: track a folder you already export to, start a new HyperFrames project, or copy in an existing one." },
        id: { title: "Tambah versi", body: "Ada tiga cara: lacak folder tempat kamu biasa mengekspor video, mulai proyek HyperFrames baru, atau salin proyek yang sudah ada." },
      },
      path: "/",
      target: "new",
    },
    {
      text: {
        en: { title: "Brief your agent", body: "Pick a task and fill in the fields to get a finished prompt. Use it in the chat here, or copy it into another agent." },
        id: { title: "Beri brief ke agenmu", body: "Pilih jenis tugas dan isi kolomnya untuk mendapat prompt yang sudah jadi. Pakai di chat di sini, atau salin ke agen lain." },
      },
      path: "/starter",
      target: "starter",
    },
    {
      text: {
        en: { title: "Chat without a terminal", body: "Talk to Claude Code or Codex right here. It knows which version you have open, and new versions appear in the Studio when it is done." },
        id: { title: "Ngobrol tanpa terminal", body: "Bicara langsung dengan Claude Code atau Codex dari sini. Ia tahu versi mana yang sedang kamu buka, dan versi baru muncul di Studio setelah selesai." },
      },
      target: "agent",
    },
    !example && {
      text: {
        en: {
          title: "Your versions appear here",
          body: "This page fills up as soon as the first video or image is made or logged. Take the tour again then to see review, stages and compare on your own work.",
        },
        id: {
          title: "Versimu muncul di sini",
          body: "Halaman ini terisi begitu video atau gambar pertama dibuat atau dicatat. Ulangi tur ini nanti untuk melihat review, stage, dan perbandingan pada karyamu sendiri.",
        },
      },
      path: "/",
      target: "versions",
    },
    example && {
      text: {
        en: {
          title: "All your versions",
          body: "Nothing gets overwritten: each version keeps its own files. The labels show its stage, its audio check and what reviewers said. Hover a video to preview it.",
        },
        id: {
          title: "Semua versimu",
          body: "Tidak ada yang tertimpa: setiap versi menyimpan filenya sendiri. Labelnya menunjukkan stage, hasil cek audio, dan hasil review. Arahkan kursor ke video untuk melihat cuplikannya.",
        },
      },
      path: "/",
      target: "versions",
    },
    example && {
      text: example.video
        ? {
            en: { title: "Review it", body: "Pause where something is off and leave a comment at that moment, then approve or request changes. Your agent can read the notes." },
            id: { title: "Review versinya", body: "Jeda di bagian yang kurang pas dan tulis komentar di detik itu, lalu pilih “Approve” atau “Request changes”. Agenmu bisa membaca catatannya." },
          }
        : {
            en: { title: "Review it", body: "Leave comments, then approve or request changes. Your agent can read the notes." },
            id: { title: "Review versinya", body: "Tulis komentar, lalu pilih “Approve” atau “Request changes”. Agenmu bisa membaca catatannya." },
          },
      path: example.href,
      target: "review",
    },
    example && {
      text: {
        en: { title: "Hand the next step to your agent", body: "A prompt that already knows this version, to use in the chat or copy. With open comments, you also get one that asks the agent to fix them." },
        id: { title: "Serahkan langkah berikutnya ke agen", body: "Prompt yang sudah memuat info versi ini, untuk dipakai di chat atau disalin. Kalau ada komentar yang belum selesai, ada juga prompt untuk meminta agen memperbaikinya." },
      },
      path: example.href,
      target: "next-step",
    },
    example?.logged && {
      text: example.video
        ? {
            en: {
              title: "Decide which one is live",
              body: "Move a version from staging to production when it is the one you publish. The audio has to pass the loudness check first, and the previous production version is archived.",
            },
            id: {
              title: "Tentukan versi yang tayang",
              body: "Pindahkan versi dari “staging” ke “production” kalau itu yang kamu publikasikan. Audionya harus lolos cek kenyaringan dulu, dan versi production sebelumnya diarsipkan.",
            },
          }
        : {
            en: { title: "Decide which one is live", body: "Move a version from staging to production when it is the one you publish. The previous production version is archived." },
            id: { title: "Tentukan versi yang tayang", body: "Pindahkan versi dari “staging” ke “production” kalau itu yang kamu publikasikan. Versi production sebelumnya diarsipkan." },
          },
      path: example.href,
      target: "stage",
    },
    example?.video && videos > 1 && {
      text: {
        en: {
          title: "Compare two versions",
          body: "Play two versions in sync and see what changed between them: settings, loudness, and for AI-generated clips the model, prompt, seed and cost.",
        },
        id: {
          title: "Bandingkan dua versi",
          body: "Putar dua versi bersamaan dan lihat apa yang berubah: pengaturan, kenyaringan audio, dan untuk video buatan AI juga model, prompt, seed, dan biayanya.",
        },
      },
      path: `/compare?a=${encodeURIComponent(example.dir)}`,
      target: "compare",
    },
    tracked > 0 && {
      text: {
        en: { title: "Automatic logging", body: "While this says “Autolog on”, new renders in your tracked folders become versions by themselves." },
        id: { title: "Pencatatan otomatis", body: "Selama di sini tertulis “Autolog on”, render baru di folder yang kamu lacak otomatis menjadi versi." },
      },
      target: "autolog",
    },
    {
      text: {
        en: { title: "That’s it", body: "You can take this tour again from here at any time. Docs explains the whole workflow in detail." },
        id: { title: "Selesai", body: "Kamu bisa mengulang tur ini kapan saja dari sini. Menu “Docs” menjelaskan seluruh alur kerjanya (dalam bahasa Inggris)." },
      },
      target: "tour",
    },
  ];
  return steps.filter((s): s is TourStep => Boolean(s));
}

/** Newest logged video if there is one, else the best stand-in, so the tour can show as many panels as possible. */
export function pickExample<T extends { kind: string; modified: string; registry: unknown }>(runs: readonly T[]): T | null {
  const score = (r: T) => (r.kind === "video" ? 2 : 0) + (r.registry ? 1 : 0);
  return [...runs].filter((r) => r.kind !== "empty").sort((a, b) => score(b) - score(a) || b.modified.localeCompare(a.modified))[0] ?? null;
}

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

const GAP = 16;
const EDGE = 12;
const clamp = (v: number, max: number) => Math.max(EDGE, Math.min(v, max));

/** Top-left corner of the card: beside the target where it fits, else over its lower right corner; centred without a target. */
export function placeCard(target: Rect | null, card: { width: number; height: number }, view: { width: number; height: number }): { left: number; top: number } {
  const maxLeft = view.width - card.width - EDGE;
  const maxTop = view.height - card.height - EDGE;
  if (!target) return { left: clamp((view.width - card.width) / 2, maxLeft), top: clamp((view.height - card.height) / 2, maxTop) };
  const right = target.left + target.width + GAP;
  const left = target.left - card.width - GAP;
  const below = target.top + target.height + GAP;
  const above = target.top - card.height - GAP;
  if (right <= maxLeft) return { left: right, top: clamp(target.top, maxTop) };
  if (left >= EDGE) return { left, top: clamp(target.top, maxTop) };
  if (below <= maxTop) return { left: clamp(target.left, maxLeft), top: below };
  if (above >= EDGE) return { left: clamp(target.left, maxLeft), top: above };
  return { left: clamp(maxLeft, maxLeft), top: clamp(maxTop, maxTop) };
}

export interface Spring {
  value: number;
  velocity: number;
}

/** Seconds the highlight and the card take to close most of the distance to a new place. */
const SMOOTH_S = 0.13;

/** One frame of a critically damped spring: starts and stops gently, never overshoots, and can change target midway. */
export function glide(s: Spring, target: number, dt: number): Spring {
  const omega = 2 / SMOOTH_S;
  const x = omega * dt;
  const decay = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const offset = s.value - target;
  const push = (s.velocity + omega * offset) * dt;
  const next = { value: target + (offset + push) * decay, velocity: (s.velocity - omega * push) * decay };
  return Math.abs(next.value - target) < 0.3 && Math.abs(next.velocity) < 5 ? { value: target, velocity: 0 } : next;
}

/** Room kept above a tall target, clear of the top bar on narrow windows. */
const TOP_ROOM = 72;

/** Where to scroll so a target (`top` in page coordinates) is centred, or starts near the top when it is tall. */
export function scrollGoal(top: number, height: number, viewHeight: number, maxScroll: number): number {
  const goal = height > viewHeight * 0.7 ? top - TOP_ROOM : top - (viewHeight - height) / 2;
  return Math.round(Math.max(0, Math.min(goal, maxScroll)));
}
