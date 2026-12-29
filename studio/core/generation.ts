// How an AI-generated clip was made (model, prompt, seed, cost, credits, tokens), kept in the run's params so versions can be compared.
// Comes from `motionmind log` flags, the Studio's log form, or a <file>.gen.json written next to the output, which is
// how a generation script passes it to autolog.
import fs from "node:fs";
import path from "node:path";
import { isFile, UserError } from "./store.ts";

export interface GenerationParams {
  model?: string;
  prompt?: string;
  /** Kept as text: many tools use 64-bit seeds, which a JSON number cannot hold exactly. */
  seed?: string;
  cost_usd?: number;
  /** Credits of the service that made it, for tools that charge those instead of dollars. */
  credits?: number;
  tokens?: number;
}

export const GENERATION_KEYS = ["model", "prompt", "seed", "cost_usd", "credits", "tokens"] as const;
type Key = (typeof GENERATION_KEYS)[number];

function parseValue(key: Key, value: unknown): string | number {
  if (key === "cost_usd" || key === "credits" || key === "tokens") {
    const n = typeof value === "string" && value.trim() ? Number(value) : value;
    const bad = typeof n !== "number" || !Number.isFinite(n) || n < 0;
    if (key !== "cost_usd" && bad) throw new UserError(`${key === "credits" ? "Credits" : "Tokens"} must be a number, 0 or more: '${value}'`);
    if (bad) throw new UserError(`Cost must be a number of US dollars, 0 or more (e.g. 0.35): '${value}'`);
    return n as number;
  }
  if (key === "seed") {
    if (typeof value === "number" && Number.isInteger(value) && !Number.isSafeInteger(value)) {
      throw new UserError(`Seed ${value} is too large for a JSON number and has lost digits; write it in quotes.`);
    }
    const text = String(value).trim();
    if (!/^-?\d+$/.test(text)) throw new UserError(`Seed must be a whole number: '${value}'`);
    return text;
  }
  if (typeof value !== "string") throw new UserError(`${key} must be text.`);
  return value.trim();
}

const blank = (v: unknown) => v === undefined || v === null || (typeof v === "string" && !v.trim());

/** Validated params; blank values are left out, a bad one throws. */
export function generationParams(input: Partial<Record<Key, unknown>>): GenerationParams {
  return Object.fromEntries(GENERATION_KEYS.filter((k) => !blank(input[k])).map((k) => [k, parseValue(k, input[k])]));
}

export const sidecarOf = (file: string) => path.join(path.dirname(file), `${path.basename(file, path.extname(file))}.gen.json`);

/**
 * Params from <file>.gen.json (clip.mp4 → clip.gen.json). A broken sidecar never stops a log, or autolog would lose
 * the render over a typo: what cannot be used is left out and named in a warning.
 */
export function readSidecar(file: string): { params: GenerationParams; warnings: string[] } {
  const sidecar = sidecarOf(file);
  if (!isFile(sidecar)) return { params: {}, warnings: [] };
  const name = path.basename(sidecar);
  let data: unknown;
  try {
    data = JSON.parse(fs.readFileSync(sidecar, "utf8"));
  } catch {
    data = null;
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) return { params: {}, warnings: [`Warning: ${name} is not a JSON object; ignored.`] };
  const params: GenerationParams = {};
  const warnings: string[] = [];
  for (const [key, value] of Object.entries(data)) {
    if (!(GENERATION_KEYS as readonly string[]).includes(key)) {
      warnings.push(`Warning: ${name}: unknown key '${key}' ignored (known: ${GENERATION_KEYS.join(", ")}).`);
      continue;
    }
    try {
      Object.assign(params, generationParams({ [key]: value }));
    } catch (err) {
      warnings.push(`Warning: ${name}: ${key} ignored. ${(err as Error).message}`);
    }
  }
  return { params, warnings };
}
