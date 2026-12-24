import {
  CONSENT_PREFIX,
  type Company,
  type CompanyId,
  companyOf,
  DEFAULT_MODEL,
  type ModelInfo,
  modelInfo,
} from "@prism/models";
import { MAX_COMPARED } from "@prism/protocol";
import type { LocalStore } from "@prism/sync";

/** What the next message can go to, from data on this device, so it works offline too. */
export interface AnswerOptions {
  /** Models the server can answer with, best first. Null until it has said once. */
  models: readonly ModelInfo[] | null;
  /** The model the next message goes to. */
  modelId: string;
  /** The models it goes to at once, when several were chosen; else none. */
  compare: readonly string[];
  /** The version of the wording the person said yes to, for each company they allowed. */
  consents: Readonly<Partial<Record<string, string>>>;
}

const DEFAULT_MODEL_KEY = "defaultModel";
export const COMPARE_KEY = "compareModels";

export async function answerOptions(store: LocalStore): Promise<AnswerOptions> {
  const settings = await store.read((tx) =>
    tx.all<{ key: string; value: string }>("SELECT key, value FROM settings"),
  );
  // Models this version of the app has never heard of are left out: it can't name them.
  const models =
    (await store.models())?.flatMap((id) => {
      const m = modelInfo(id);
      return m ? [m] : [];
    }) ?? null;
  const chosen = settings.find((s) => s.key === DEFAULT_MODEL_KEY)?.value ?? DEFAULT_MODEL;
  const usable = models === null || models.some((m) => m.id === chosen);
  // Only models this device can name and the server still offers. Fewer than two is not a
  // comparison.
  const wanted = (settings.find((s) => s.key === COMPARE_KEY)?.value ?? "")
    .split(",")
    .filter((id) => (models ? models.some((m) => m.id === id) : modelInfo(id) !== undefined));
  const compare = [...new Set(wanted)].slice(0, MAX_COMPARED);
  return {
    models,
    modelId: usable ? chosen : (models?.[0]?.id ?? DEFAULT_MODEL),
    compare: compare.length > 1 ? compare : [],
    consents: Object.fromEntries(
      settings
        .filter((s) => s.key.startsWith(CONSENT_PREFIX) && s.value !== "")
        .map((s) => [s.key.slice(CONSENT_PREFIX.length), s.value]),
    ),
  };
}

/** The person has said yes to this company, in the words we use now. */
export function isAllowed(o: AnswerOptions, company: Company): boolean {
  return o.consents[company.id] === company.consentVersion;
}

/** The company the person must allow before a message can go to this model, if any. */
export function mustAllow(o: AnswerOptions, modelId: string): Company | null {
  const company = companyOf(modelId);
  return company && !isAllowed(o, company) ? company : null;
}

/** Companies among the models on offer, each once. */
export function companiesOf(models: readonly ModelInfo[]): Company[] {
  const byId = new Map<CompanyId, Company>();
  for (const m of models) {
    const c = companyOf(m.id);
    if (c) byId.set(c.id, c);
  }
  return [...byId.values()];
}
