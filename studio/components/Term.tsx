import { useId } from "react";
import { GLOSSARY, type GlossaryKey } from "@/lib/glossary";

/**
 * A term with its plain-language definition: hover or keyboard focus shows it (CSS only, works in server components).
 * The definition is also the accessible description, so screen readers get it without the hover.
 */
export function Term({ k, children }: { k: GlossaryKey; children: React.ReactNode }) {
  const id = `term-${k}-${useId()}`; // unique: a page can show the same term twice
  return (
    <span className="term" tabIndex={0} aria-describedby={id}>
      {children}
      <span className="term-mark" aria-hidden>
        ?
      </span>
      <span className="term-tip" role="tooltip" id={id}>
        {GLOSSARY[k]}
      </span>
    </span>
  );
}
