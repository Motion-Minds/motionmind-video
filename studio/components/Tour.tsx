"use client";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { glide, placeCard, scrollGoal, TOUR_LANGS, TOUR_UI, tourLang, type Rect, type Spring, type TourLang, type TourStep } from "@/lib/tour";

const EVENT = "motionmind:tour";
const SEEN_KEY = "motionmind.tour";
const LANG_KEY = "motionmind.tour-lang";
const LANG_NAMES: Record<TourLang, string> = { en: "English", id: "Indonesia" };
/** How long a step waits for its page and element before it is shown without a highlight. */
const FIND_MS = 4000;
const PAD = 6;
/** Fade-out before the tour is removed; same as the .leaving transition in globals.css. */
const LEAVE_MS = 180;

export const startTour = () => window.dispatchEvent(new Event(EVENT));

// Storage can be blocked; the tour then simply offers itself again next time.
function recall(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function remember(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* see above */
  }
}
const markSeen = () => remember(SEEN_KEY, new Date().toISOString());

/** Changes the tour's language only, and keeps it for next time. */
function LangSwitch({ lang, onChange }: { lang: TourLang; onChange: (lang: TourLang) => void }) {
  return (
    <div className="tour-lang" role="group" aria-label={TOUR_UI[lang].language}>
      {TOUR_LANGS.map((l) => (
        <button key={l} type="button" lang={l} aria-pressed={l === lang} onClick={() => onChange(l)}>
          {LANG_NAMES[l]}
        </button>
      ))}
    </div>
  );
}

/** Lives in the layout, so it stays open while its steps move between pages. Offers itself once per browser. */
export function Tour({ steps }: { steps: TourStep[] }) {
  // The steps are fixed when the tour starts: a render logged meanwhile must not shift the one being read.
  const [running, setRunning] = useState<TourStep[] | null>(null);
  const [offer, setOffer] = useState(false);
  const [lang, setLang] = useState<TourLang>("en");
  const pick = (l: TourLang) => (remember(LANG_KEY, l), setLang(l));
  const start = () => {
    markSeen();
    setOffer(false);
    setRunning(steps);
  };
  const stop = useCallback(() => setRunning(null), []);
  const latest = useRef(start);
  latest.current = start;

  useEffect(() => {
    setOffer(recall(SEEN_KEY) === null);
    setLang(tourLang(recall(LANG_KEY), navigator.language));
    const on = () => latest.current();
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);

  if (running) return <TourCard steps={running} lang={lang} onLang={pick} onClose={stop} />;
  if (!offer) return null;
  const ui = TOUR_UI[lang];
  return (
    <section className="tour-offer" lang={lang} aria-label="Guided tour">
      <LangSwitch lang={lang} onChange={pick} />
      <p>
        <b>{ui.offerLead}</b> {ui.offer}
      </p>
      <div className="inline-form">
        <button type="button" className="btn primary" onClick={start}>
          {ui.start}
        </button>
        <button type="button" className="btn" onClick={() => (markSeen(), setOffer(false))}>
          {ui.decline}
        </button>
      </div>
    </section>
  );
}

type Box = "left" | "top" | "width" | "height";
interface Motion {
  spot: Record<Box, Spring> | null;
  card: Record<"left" | "top", Spring> | null;
}

const at = (value: number): Spring => ({ value, velocity: 0 });

function TourCard({ steps, lang, onLang, onClose }: { steps: TourStep[]; lang: TourLang; onLang: (lang: TourLang) => void; onClose: () => void }) {
  const router = useRouter();
  const pathname = usePathname();
  const [index, setIndex] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const spotlight = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  /** Kept across steps, so the next one starts from where the highlight and card are now. */
  const motion = useRef<Motion>({ spot: null, card: null });
  const step = steps[index];
  const text = step.text[lang];
  const ui = TOUR_UI[lang];
  const last = index === steps.length - 1;
  const go = (n: number) => setIndex((i) => Math.max(0, Math.min(steps.length - 1, i + n)));
  const leave = () => setLeaving(true);

  useEffect(() => {
    if (!leaving) return;
    const id = setTimeout(onClose, LEAVE_MS);
    return () => clearTimeout(id);
  }, [leaving, onClose]);

  // A modal <dialog>: the page behind it is inert, so the tour cannot change anything by accident.
  // A layout effect, before the one that measures the card: a closed dialog has no size.
  useLayoutEffect(() => {
    const el = dialog.current;
    const before = document.activeElement;
    el?.showModal();
    return () => {
      el?.close();
      if (before instanceof HTMLElement) before.focus({ preventScroll: true });
    };
  }, []);

  // Captured before the page's own shortcuts (Space, C, … on a version page) can react to it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  const here = useRef(pathname);
  here.current = pathname;
  /** Page last asked for: on quick key presses the previous navigation may not have finished yet. */
  const asked = useRef(pathname);
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
    const page = step.path?.split("?")[0];
    if (step.path && page && (page !== here.current || page !== asked.current)) {
      asked.current = page;
      router.push(step.path);
    }
    const upcoming = steps[steps.indexOf(step) + 1]?.path;
    if (upcoming) router.prefetch(upcoming);

    // One loop moves everything: the target appears after a page change and shifts while the page scrolls or media
    // loads, so CSS transitions towards a fixed place would jump. It writes styles directly instead of re-rendering.
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const began = performance.now();
    let then = began;
    let frame = 0;
    let placed = "";
    let previous: Element | null = null;
    let scrollY = window.scrollY;
    /** Scroll position being travelled to; the card already heads for where the target will be. */
    let goal: number | null = null;
    const letGo = () => (goal = null);

    const track = () => {
      frame = requestAnimationFrame(track);
      const now = performance.now();
      const dt = Math.min((now - then) / 1000, 1 / 30);
      then = now;
      const m = motion.current;
      const card = dialog.current;
      const spot = spotlight.current;
      if (!card || !spot) return;

      const arrived = !page || page === here.current;
      const el = arrived && step.target ? document.querySelector(`[data-tour="${step.target}"]`) : null;
      const waiting = Boolean(step.target) && !el && now - began < FIND_MS;
      let rect: Rect | null = null;
      if (el) {
        const r = el.getBoundingClientRect();
        rect = { left: r.left - PAD, top: r.top - PAD, width: r.width + 2 * PAD, height: r.height + 2 * PAD };
        // Scroll to it once, and again when the page shifts under it (a video that loads), but not when the person scrolls.
        const place = `${Math.round(r.top + window.scrollY)} ${Math.round(r.height)}`;
        const behavior = still ? "instant" : "smooth";
        if (el.closest(".sidebar")) {
          if (!placed) el.scrollIntoView({ block: "nearest", inline: "nearest", behavior });
        } else if (place !== placed) {
          goal = scrollGoal(r.top + window.scrollY, r.height, window.innerHeight, document.documentElement.scrollHeight - window.innerHeight);
          window.scrollTo({ top: goal, behavior });
        }
        placed = place;
      }

      // The highlight sticks to the page while it scrolls; only the way to a new target is animated.
      if (m.spot && el && el === previous && !el.closest(".sidebar")) m.spot.top.value -= window.scrollY - scrollY;
      scrollY = window.scrollY;
      previous = el;
      if (goal !== null && Math.abs(goal - scrollY) < 1) goal = null;

      spot.dataset.open = String(Boolean(rect));
      if (rect) {
        const to = rect;
        const from = m.spot;
        const next = (k: Box) => (from && !still ? glide(from[k], to[k], dt) : at(to[k]));
        m.spot = { left: next("left"), top: next("top"), width: next("width"), height: next("height") };
        for (const k of ["left", "top", "width", "height"] as const) spot.style[k] = `${m.spot[k].value}px`;
      }
      // While the next page loads the card stays where it is, instead of going to the middle and back.
      if (!waiting || !m.card) {
        const settled = rect && goal !== null ? { ...rect, top: rect.top + scrollY - goal } : rect;
        const to = placeCard(settled, { width: card.offsetWidth, height: card.offsetHeight }, { width: window.innerWidth, height: window.innerHeight });
        const from = m.card;
        m.card = from && !still ? { left: glide(from.left, to.left, dt), top: glide(from.top, to.top, dt) } : { left: at(to.left), top: at(to.top) };
        card.style.transform = `translate(${m.card.left.value}px, ${m.card.top.value}px)`;
      }
    };
    track();
    window.addEventListener("wheel", letGo, { passive: true });
    window.addEventListener("touchmove", letGo, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("wheel", letGo);
      window.removeEventListener("touchmove", letGo);
    };
  }, [step, steps, router]);

  return (
    <>
      <div ref={spotlight} className={`tour-spot ${leaving ? "leaving" : ""}`} aria-hidden />
      <dialog
        ref={dialog}
        lang={lang}
        className={`tour-card ${leaving ? "leaving" : ""}`}
        aria-labelledby="tour-title"
        aria-describedby="tour-body"
        onCancel={(e) => (e.preventDefault(), leave())}
        // The browser may close it on Esc without asking; ignore the late event of a dialog that is open again.
        onClose={(e) => !e.currentTarget.open && onClose()}
      >
        <div className="tour-top">
          <p className="muted small">{ui.count(index + 1, steps.length)}</p>
          <LangSwitch lang={lang} onChange={onLang} />
        </div>
        <div key={`${index}-${lang}`} className="tour-text">
          <h2 id="tour-title" ref={heading} tabIndex={-1}>
            {text.title}
          </h2>
          <p id="tour-body">{text.body}</p>
        </div>
        <div className="tour-actions">
          {!last && (
            <button type="button" className="tour-skip" onClick={leave}>
              {ui.skip}
            </button>
          )}
          {index > 0 && (
            <button type="button" className="btn" onClick={() => go(-1)}>
              {ui.back}
            </button>
          )}
          <button type="button" className="btn primary" onClick={() => (last ? leave() : go(1))}>
            {last ? ui.done : ui.next}
          </button>
        </div>
      </dialog>
    </>
  );
}
