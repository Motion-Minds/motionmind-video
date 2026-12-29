// What the Higgsfield page asks for a model. No Node imports: the server checks the same fields the form shows.

export interface HfParam {
  name: string;
  type: string;
  default?: unknown;
  required?: boolean;
  enum?: string[];
}
export interface HfModel {
  job_type: string;
  display_name: string;
  type: string;
  params: HfParam[];
}
export type HfValues = Record<string, string>;

export interface HfField {
  name: string;
  label: string;
  kind: "text" | "choice" | "number" | "switch";
  options: string[];
  initial: string;
  required: boolean;
}

/** Name of the parameter that takes an earlier image as the first frame. */
export const START_IMAGE = "start_image";
export const JOB_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function kindOf(p: HfParam): HfField["kind"] | null {
  if (p.name === "prompt") return "text";
  if (p.enum?.length) return "choice";
  if (/^(integer|number)\b/.test(p.type)) return "number";
  return /^boolean\b/.test(p.type) ? "switch" : null;
}

/** The settings a person can fill in: the prompt first. Media, ids and other free text are left at the model's default. */
export function fieldsOf(model: Pick<HfModel, "params">): HfField[] {
  const fields = model.params.flatMap((p): HfField[] => {
    const kind = kindOf(p);
    if (!kind) return [];
    const label = p.name.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
    return [{ name: p.name, label, kind, options: (p.enum ?? []).map(String), initial: p.default == null ? "" : String(p.default), required: Boolean(p.required) }];
  });
  return fields.sort((a, b) => Number(b.kind === "text") - Number(a.kind === "text"));
}

/** Required settings this page has no field for (a source video, say): such a model has to be used on higgsfield.ai. */
export const missingFields = (model: Pick<HfModel, "params">): string[] =>
  model.params.filter((p) => p.required && !kindOf(p) && p.name !== START_IMAGE).map((p) => p.name);

export const takesStartImage = (model: Pick<HfModel, "params">) => model.params.some((p) => p.name === START_IMAGE);

/** What the form starts with: the model's defaults, then what a link or the previous model asked for, where it fits. */
export function initialValues(model: Pick<HfModel, "params">, asked: HfValues): HfValues {
  const values: HfValues = {};
  for (const f of fieldsOf(model)) {
    const want = Object.hasOwn(asked, f.name) ? asked[f.name] : undefined;
    values[f.name] = want !== undefined && (f.kind !== "choice" || f.options.includes(want)) ? want : f.initial;
  }
  if (takesStartImage(model) && JOB_ID.test(asked[START_IMAGE] ?? "")) {
    values[START_IMAGE] = asked[START_IMAGE];
    // Seedance only takes a first frame in this mode.
    const modes = fieldsOf(model).find((f) => f.name === "mode")?.options ?? [];
    if (values.mode === "t2v" && modes.includes("omni_reference")) values.mode = "omni_reference";
  }
  return values;
}

const RUNNING = /queue|pending|progress|running|processing|waiting|created|started/i;
export const isRunning = (status: string) => RUNNING.test(status);
