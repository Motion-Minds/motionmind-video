"use client";
import { useMemo, useState } from "react";
import { copyText } from "@/lib/clipboard";
import { openAgent } from "./agent-client";
import type { StarterKit } from "@/lib/hub";
import { fillTemplate, FORMAT_OPTIONS } from "@/lib/prompts";

export interface StarterCampaign {
  brand: string;
  campaign: string;
  nextVersion: number;
  runs: string[];
}

type FieldDef = { label: string; kind: "text" | "area" | "select" | "number"; placeholder?: string; options?: string[]; initial?: string };

const FIELDS: Record<string, FieldDef> = {
  goal: { label: "Goal / key message", kind: "area", placeholder: "Shop owners know stock is running low before it runs out" },
  audience: { label: "Audience", kind: "text", placeholder: "Owners of small shops & cafés" },
  cta: { label: "CTA", kind: "text", placeholder: "example.com" },
  format: { label: "Format", kind: "select", options: FORMAT_OPTIONS },
  duration: { label: "Duration (seconds)", kind: "number", initial: "30" },
  audio: { label: "Audio", kind: "select", options: ["music + SFX, no VO", "VO (MP3 to follow) + music + SFX", "temporary TTS guide VO + music + SFX", "no audio"] },
  content: { label: "Content / screens that must appear", kind: "area", placeholder: "Stock page, low-stock card, notification… (or: pick from captures)" },
  refs: { label: "References", kind: "text", placeholder: "~/Downloads/ref.mp4 seconds 0–3 (copy the technique, not the assets)" },
  style: { label: "Style", kind: "text", placeholder: "follow campaign <name> TASTE.md · or new" },
  change: { label: "What changes", kind: "area", placeholder: "New hook: open on a lost receipt; calmer music" },
  notes: { label: "Review notes", kind: "area", placeholder: "- 8 s: tap is too fast\n- end card: URL too small" },
  slides: { label: "Number of slides", kind: "number", initial: "4" },
  extra: { label: "Extra instructions", kind: "area", placeholder: "Anything specific to this task" },
};

/**
 * `initial` comes from the URL (?kit=revision&brand=…&notes=…): the "Edit in Starter kit" links on a version or
 * campaign page open the same prompt here, filled in, to adjust before copying.
 */
export function StarterKitBuilder({ kits, brands, campaigns, initial = {} }: { kits: StarterKit[]; brands: string[]; campaigns: StarterCampaign[]; initial?: Record<string, string> }) {
  const [kitId, setKitId] = useState(kits.some((k) => k.id === initial.kit) ? initial.kit : (kits[0]?.id ?? ""));
  const kit = kits.find((k) => k.id === kitId) ?? kits[0];
  const [values, setValues] = useState<Record<string, string>>(() => ({
    ...Object.fromEntries(Object.entries(FIELDS).map(([k, f]) => [k, f.initial ?? f.options?.[0] ?? ""])),
    ...Object.fromEntries(Object.entries(initial).filter(([k]) => k !== "kit")),
  }));
  const [copied, setCopied] = useState<boolean | "failed">(false);
  const set = (k: string, v: string) => {
    setCopied(false);
    setValues((old) => ({ ...old, [k]: v }));
  };

  const brand = values.brand ?? "";
  const brandCampaigns = campaigns.filter((c) => c.brand === brand);
  const current = brandCampaigns.find((c) => c.campaign === values.campaign);
  const existingOnly = kit?.fields.includes("run") || kit?.fields.includes("version");
  const version = values.version || (current ? `v${current.nextVersion}-` : "");
  const prompt = useMemo(
    () => (kit ? fillTemplate(kit.template, { ...values, version, run: values.run || current?.runs[0] || "" }) : ""),
    [kit, values, version, current],
  );

  if (!kit) return <div className="empty">No starter kits in starter-kits/ yet.</div>;

  return (
    <div className="grid two" data-tour="starter">
      <section className="panel form">
        <div className="chips">
          {kits.map((k) => (
            <button key={k.id} type="button" className={`chip ${k.id === kit.id ? "on" : ""}`} onClick={() => setKitId(k.id)}>
              {k.title}
            </button>
          ))}
        </div>
        <p className="muted small">{kit.description}</p>

        <div className="form-row">
          <label className="field">
            Brand
            {existingOnly ? (
              <select value={brand} onChange={(e) => (set("brand", e.target.value), set("campaign", ""), set("run", ""), set("version", ""))}>
                <option value="">— select —</option>
                {brands.map((b) => (
                  <option key={b}>{b}</option>
                ))}
              </select>
            ) : (
              <>
                <input value={brand} list="brands-starter" onChange={(e) => set("brand", e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-"))} placeholder="my-cafe" />
                <datalist id="brands-starter">
                  {brands.map((b) => (
                    <option key={b} value={b} />
                  ))}
                </datalist>
              </>
            )}
          </label>
          <label className="field">
            Campaign {existingOnly ? "(existing)" : "(new: lowercase-with-hyphens)"}
            {existingOnly ? (
              <select value={values.campaign ?? ""} onChange={(e) => (set("campaign", e.target.value), set("run", ""), set("version", ""))}>
                <option value="">— select —</option>
                {brandCampaigns.map((c) => (
                  <option key={c.campaign}>{c.campaign}</option>
                ))}
              </select>
            ) : (
              <input value={values.campaign ?? ""} onChange={(e) => set("campaign", e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-"))} placeholder="safe-stock-30s" />
            )}
          </label>
          {kit.fields.includes("version") && (
            <label className="field">
              New version
              <input value={version} onChange={(e) => set("version", e.target.value)} placeholder="v4-new-hook" />
            </label>
          )}
          {kit.fields.includes("run") && (
            <label className="field">
              Run
              <select value={values.run || current?.runs[0] || ""} onChange={(e) => set("run", e.target.value)}>
                {(current?.runs ?? []).map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
            </label>
          )}
        </div>
        {!existingOnly && brandCampaigns.some((c) => c.campaign === values.campaign) && (
          <p className="small" style={{ color: "var(--amber)" }}>
            This campaign already exists. For a new execution of the same message, use the &ldquo;New version&rdquo; kit.
          </p>
        )}

        {kit.fields
          .filter((k) => FIELDS[k])
          .map((k) => {
            const f = FIELDS[k];
            return (
              <label key={k} className="field">
                {f.label}
                {f.kind === "area" ? (
                  <textarea rows={k === "extra" || k === "notes" ? 4 : 2} value={values[k]} placeholder={f.placeholder} onChange={(e) => set(k, e.target.value)} />
                ) : f.kind === "select" ? (
                  <select value={values[k]} onChange={(e) => set(k, e.target.value)}>
                    {f.options!.map((o) => (
                      <option key={o}>{o}</option>
                    ))}
                  </select>
                ) : (
                  <input type={f.kind === "number" ? "number" : "text"} value={values[k]} placeholder={f.placeholder} onChange={(e) => set(k, e.target.value)} />
                )}
              </label>
            );
          })}
      </section>

      <section className="panel">
        <div className="page-head" style={{ marginBottom: 12 }}>
          <h2 style={{ margin: 0 }}>Prompt</h2>
          <div className="inline-form">
            <button type="button" className="btn" disabled={!brand || !values.campaign} onClick={() => openAgent(prompt)}>
              Use in chat
            </button>
            <button
              type="button"
              className="btn primary"
              disabled={!brand || !values.campaign}
              onClick={async () => setCopied((await copyText(prompt)) ? true : "failed")}
            >
              {copied === true ? "Copied ✓" : "Copy prompt"}
            </button>
          </div>
        </div>
        {(!brand || !values.campaign) && <p className="field-hint" style={{ margin: "0 0 10px" }}>Choose a brand and a campaign first: the prompt needs them.</p>}
        {copied === "failed" && (
          <div className="result err" role="alert" style={{ marginBottom: 10 }}>
            Couldn&rsquo;t copy automatically. Select the prompt below and press ⌘C (Ctrl+C).
          </div>
        )}
        <pre className="log" style={{ minHeight: 360, userSelect: "text" }}>{prompt}</pre>
        <p className="muted small" style={{ marginTop: 10 }}>
          Use it in the chat here, or paste it into Claude Code / omp / Codex opened in the MotionMind folder. The template lives in <code>starter-kits/{kit.id}.md</code>; edit it or
          add .md files there for new kits.
        </p>
      </section>
    </div>
  );
}
