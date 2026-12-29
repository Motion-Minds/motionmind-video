// Token counts and prices in words. No imports: also used in the browser and by the CLI's tests.

/** 950 → "950", 12345 → "12.3k", 4200000 → "4.2M" */
export function tokens(n: number): string {
  const short = (v: number, unit: string) => `${v >= 100 ? Math.round(v) : Math.round(v * 10) / 10}${unit}`;
  return n < 1000 ? String(Math.round(n)) : n < 999_500 ? short(n / 1000, "k") : short(n / 1_000_000, "M");
}

export const dollars = (n: number): string => (n > 0 && n < 0.01 ? "<$0.01" : `$${n.toFixed(2)}`);

interface Used {
  input: number;
  cached: number;
  output: number;
  cost_usd: number | null;
}

export const usageLine = (u: Used): string =>
  [`${tokens(u.input + u.output)} tokens`, u.cached && `${tokens(u.cached)} from cache`, u.cost_usd !== null && `≈ ${dollars(u.cost_usd)} at API prices`].filter(Boolean).join(" · ");

export const clipLine = (c: { credits: number | null; tokens: number | null; cost_usd: number | null }): string =>
  [c.credits && `${c.credits} ${c.credits === 1 ? "credit" : "credits"}`, c.tokens && `${tokens(c.tokens)} tokens`, c.cost_usd && dollars(c.cost_usd)].filter(Boolean).join(" · ") || "free or unknown";
