import type { RawUsage } from './events.ts';
import { countOrZero } from './usage.ts';

export interface ModelPrices {
  input: number;
  output: number;
  cacheCreate: number;
  cacheRead: number;
}

// Table statique embarquée (local-only : jamais de fetch).
// Contre-vérifiée au centime sur des sessions réelles via l'API /tokens
// d'agent-viz. USD par token.
// PRICES = tarif COURANT ; un barème antérieur naît d'une adoption datée (mergeAdopted).
const PRICES: Record<string, ModelPrices> = {
  // Famille Claude 5 (2026).
  'claude-fable-5': { input: 1e-5, output: 5e-5, cacheCreate: 1.25e-5, cacheRead: 1e-6 },
  // Même palier que Fable 5, sauf la relecture de cache : 0,25 $/M, soit 0,025 × l'entrée.
  'claude-fable-5-1': { input: 1e-5, output: 5e-5, cacheCreate: 1.25e-5, cacheRead: 2.5e-7 },
  // Relecture de cache à 0,025 × l'entrée, comme Fable 5.1.
  'claude-fable-5-2': { input: 8e-6, output: 4e-5, cacheCreate: 1e-5, cacheRead: 2e-7 },
  'claude-mythos-5-1': { input: 1e-5, output: 5e-5, cacheCreate: 1.25e-5, cacheRead: 2.5e-7 },
  'claude-mythos-5': { input: 1e-5, output: 5e-5, cacheCreate: 1.25e-5, cacheRead: 1e-6 },
  // Relecture de cache à 0,05 × l'entrée, et non 0,1 × comme les autres Opus.
  'claude-opus-5-5': { input: 4e-6, output: 2e-5, cacheCreate: 5e-6, cacheRead: 2e-7 },
  'claude-opus-5': { input: 5e-6, output: 2.5e-5, cacheCreate: 6.25e-6, cacheRead: 5e-7 },
  // Le tarif de lancement est devenu le tarif normal : la hausse à 3/15 annoncée
  // n'a pas eu lieu (page des tarifs d'Anthropic).
  'claude-sonnet-5': { input: 2e-6, output: 1e-5, cacheCreate: 2.5e-6, cacheRead: 2e-7 },
  'claude-opus-4-8': { input: 5e-6, output: 2.5e-5, cacheCreate: 6.25e-6, cacheRead: 5e-7 },
  'claude-opus-4-7': { input: 5e-6, output: 2.5e-5, cacheCreate: 6.25e-6, cacheRead: 5e-7 },
  'claude-opus-4-6': { input: 5e-6, output: 2.5e-5, cacheCreate: 6.25e-6, cacheRead: 5e-7 },
  'claude-opus-4-5': { input: 5e-6, output: 2.5e-5, cacheCreate: 6.25e-6, cacheRead: 5e-7 },
  'claude-sonnet-4-6': { input: 3e-6, output: 1.5e-5, cacheCreate: 3.75e-6, cacheRead: 3e-7 },
  'claude-sonnet-4-5': { input: 3e-6, output: 1.5e-5, cacheCreate: 3.75e-6, cacheRead: 3e-7 },
  'claude-haiku-4-5': { input: 1e-6, output: 5e-6, cacheCreate: 1.25e-6, cacheRead: 1e-7 },
  // Tarif des prompts jusqu'à 100 000 jetons ; au-delà, LONG_PROMPT_PRICES.
  'claude-haiku-5-5': { input: 1e-7, output: 5e-7, cacheCreate: 1.25e-7, cacheRead: 1e-8 },
  // Modèles d'OpenAI lus dans les sessions Codex : tarif standard de la page des tarifs de
  // l'API, palier d'entrée sous 272 000 jetons — la fenêtre que Codex annonce reste en dessous.
  'gpt-6-astra': { input: 1e-5, output: 5e-5, cacheCreate: 1.25e-5, cacheRead: 1e-6 },
  // Relecture de cache à 0,05 × l'entrée, et non 0,1 × comme les autres modèles d'OpenAI.
  'gpt-6.1-sol': { input: 2e-6, output: 1e-5, cacheCreate: 2.5e-6, cacheRead: 1e-7 },
  'gpt-5.6-sol': { input: 4e-6, output: 2e-5, cacheCreate: 5e-6, cacheRead: 4e-7 },
  'gpt-5.6-terra': { input: 2e-6, output: 1.2e-5, cacheCreate: 2.5e-6, cacheRead: 2e-7 },
  'gpt-5.6-luna': { input: 2e-7, output: 1.2e-6, cacheCreate: 2.5e-7, cacheRead: 2e-8 },
  // Modèle de Google lu dans les sessions Antigravity : tarif payant standard de l'API Gemini.
  // Google ne facture pas l'écriture de cache à part : elle est au prix de l'entrée.
  'gemini-3.8-flash': { input: 7.5e-7, output: 3.75e-6, cacheCreate: 7.5e-7, cacheRead: 7.5e-8 },
};

// Tarif du mode rapide, repris de la page des tarifs d'Anthropic ; les multiplicateurs
// de cache s'y appliquent comme au tarif normal. Pas de ligne Opus 4.6 : une demande
// rapide y est servie en vitesse normale et marquée `"standard"`.
const FAST_PRICES: Record<string, ModelPrices> = {
  'claude-opus-5-5': { input: 8e-6, output: 4e-5, cacheCreate: 1e-5, cacheRead: 4e-7 },
  'claude-fable-5-2': { input: 1.6e-5, output: 8e-5, cacheCreate: 2e-5, cacheRead: 4e-7 },
  'claude-opus-5': { input: 1e-5, output: 5e-5, cacheCreate: 1.25e-5, cacheRead: 1e-6 },
  'claude-opus-4-8': { input: 1e-5, output: 5e-5, cacheCreate: 1.25e-5, cacheRead: 1e-6 },
};

// Tarif par longueur de prompt : un appel dont le prompt dépasse `above` jetons paie ces prix
// sur tous ses jetons, sortie comprise. Le prompt est tout ce que le modèle reçoit : entrée,
// écritures et relectures de cache.
export interface LongPromptPrices { above: number; prices: ModelPrices }
const LONG_PROMPT_PRICES: Record<string, LongPromptPrices> = {
  'claude-haiku-5-5': { above: 100_000, prices: { input: 5e-7, output: 2.5e-6, cacheCreate: 6.25e-7, cacheRead: 5e-8 } },
};

// Les périodes datées ANTÉRIEURES au tarif courant, triées par `until` croissant. Chacune
// s'applique aux messages horodatés STRICTEMENT avant son `until` (ISO UTC, comparaison
// lexicographique — les deux formats sont zéro-paddés).
export interface PricePeriod {
  until: string;
  prices: ModelPrices;
  /** Tarif du mode rapide de la période ; absent quand le modèle n'en avait pas. */
  fast?: ModelPrices;
}

// Zéro VOULU : modèles non facturables PAR NATURE — un 0 $ inscrit ici et commenté,
// jamais un tarif qu'on ignore. La règle « jamais de zéro silencieux » porte
// sur les modèles INCONNUS ; ceux-ci sont connus, à 0 $. Un nouveau modèle
// local = une ligne ici.
const ZERO_COST: Record<string, string> = {
  '<synthetic>': 'artefact du harnais Claude Code — aucun appel API',
  'ministral-3:latest': 'modèle local Ollama — inférence locale, 0 $ API',
};

// Descriptif produit par modèle (libellé lisible, fenêtre de contexte) —
// jamais lu par computeCost : la tarification reste dans PRICES. Le serveur
// les sert tels quels (src/server/pricing.ts).
const MODEL_INFO: Record<string, { label: string; maxInput: number }> = {
  'claude-fable-5': { label: 'Fable 5', maxInput: 1_000_000 },
  'claude-fable-5-1': { label: 'Fable 5.1', maxInput: 1_000_000 },
  'claude-fable-5-2': { label: 'Fable 5.2', maxInput: 1_000_000 },
  'claude-mythos-5': { label: 'Mythos 5', maxInput: 1_000_000 },
  'claude-mythos-5-1': { label: 'Mythos 5.1', maxInput: 1_000_000 },
  'claude-opus-5-5': { label: 'Opus 5.5', maxInput: 1_000_000 },
  'claude-opus-5': { label: 'Opus 5', maxInput: 1_000_000 },
  'claude-sonnet-5': { label: 'Sonnet 5', maxInput: 1_000_000 },
  'claude-opus-4-8': { label: 'Opus 4.8', maxInput: 1_000_000 },
  'claude-opus-4-7': { label: 'Opus 4.7', maxInput: 1_000_000 },
  'claude-opus-4-6': { label: 'Opus 4.6', maxInput: 1_000_000 },
  'claude-opus-4-5': { label: 'Opus 4.5', maxInput: 200_000 },
  'claude-sonnet-4-6': { label: 'Sonnet 4.6', maxInput: 1_000_000 },
  'claude-sonnet-4-5': { label: 'Sonnet 4.5', maxInput: 200_000 },
  'claude-haiku-4-5': { label: 'Haiku 4.5', maxInput: 200_000 },
  'claude-haiku-5-5': { label: 'Haiku 5.5', maxInput: 1_000_000 },
  // La fenêtre est celle que Codex écrit dans chaque ligne de jetons (`model_context_window`).
  'gpt-6-astra': { label: 'GPT-6 Astra', maxInput: 258_400 },
  'gpt-6.1-sol': { label: 'GPT-6.1 Sol', maxInput: 258_400 },
  'gpt-5.6-sol': { label: 'GPT-5.6 Sol', maxInput: 258_400 },
  'gpt-5.6-terra': { label: 'GPT-5.6 Terra', maxInput: 258_400 },
  'gpt-5.6-luna': { label: 'GPT-5.6 Luna', maxInput: 258_400 },
  'gemini-3.8-flash': { label: 'Gemini 3.8 Flash', maxInput: 1_048_576 },
};

/**
 * Ramène un id modèle à sa forme canonique : retire suffixe [1m]/[200k],
 * préfixes de transport et de routage régional, versions -vN[:M] et dates.
 *
 * Définition UNIQUE de la normalisation du produit : le serveur
 * (`src/server/pricing.ts`) l'importe. Deux copies divergent en silence, et le
 * moteur annonce alors « coût partiel » sur un identifiant que le serveur tarife.
 *
 * Les préfixes s'EMPILENT (`bedrock/anthropic.…`) : une alternance appliquée
 * une seule fois n'en retirait qu'un et laissait l'identifiant inconnu. D'où
 * une substitution par préfixe, dans l'ordre du plus externe au plus interne.
 * Le routeur régional passe AVANT `anthropic.` nu, sinon `us.anthropic.X`
 * tomberait à travers et resterait un modèle au tarif inconnu.
 */
export function normalizeModel(mid: string | null | undefined): string | null {
  if (mid === null || mid === undefined) return null;
  let s = mid.trim();
  if (s === '') return null;
  s = s.replace(/\[[^\]]*\]$/, '');
  s = s.replace(/^bedrock\//, '');
  s = s.replace(/^vertex_ai\//, '');
  s = s.replace(/^vertex\//, '');
  s = s.replace(/^(global|us|eu|au)\.anthropic\./, '');
  s = s.replace(/^anthropic\./, '');
  s = s.replace(/^anthropic\//, '');
  s = s.replace(/-v\d+:\d+$/, '');
  s = s.replace(/-v\d+$/, '');
  s = s.replace(/[-@]\d{8}$/, '');
  return s;
}

export interface CostResult {
  usd: number | null;
  known: boolean;
  model: string | null;
}

/** Un prix repris de la page des tarifs d'Anthropic par la vigie, lu dans ~/.agent-viz/prices.json. */
export interface AdoptedPrice {
  prices: ModelPrices;
  maxInput: number;
  /** null : modèle absent de la table embarquée, le prix vaut pour tout message. */
  from: string | null;
  /** Le tarif courant que l'adoption remplace ; null pour un modèle nouveau. */
  replaces: ModelPrices | null;
  adoptedAt: string;
  source: 'anthropic';
  /** Tarif du mode rapide adopté ; absent quand la page n'en donne pas ou qu'il n'a pas changé. */
  fast?: ModelPrices;
  /** Le tarif rapide que l'adoption datée remplace ; null quand le modèle n'en avait pas.
   *  Présent avec `fast` sur un changement de tarif, absent sur un modèle nouveau. */
  replacesFast?: ModelPrices | null;
  /** Tarif des prompts longs d'un modèle nouveau ; absent quand la page n'en donne pas. */
  longPrompt?: LongPromptPrices;
}
export type AdoptedPrices = Readonly<Record<string, readonly AdoptedPrice[]>>;
export interface AdoptionMark { source: 'anthropic'; adoptedAt: string; from: string | null }

export interface Pricing {
  computeCost(usage: RawUsage, model: string | null | undefined, at?: string): CostResult;
  // `speed` est obligatoire, même `undefined` : l'oublier rendrait « tarifé » un message
  // rapide que computeCost laisse sans prix, soit un zéro silencieux dans le total.
  pricingKindOf(model: string | null | undefined, at: string | undefined, speed: string | null | undefined): PricingKind;
  priceTable(): PriceTable;
}

// Ce que la formule lit du barème : le tarif daté, le tarif rapide et les prompts longs.
interface Lookup {
  priceAt: (model: string, at: string) => ModelPrices | undefined;
  fastAt: (model: string, at: string) => ModelPrices | undefined;
  long: Record<string, LongPromptPrices>;
}

const FIELDS = ['input', 'output', 'cacheCreate', 'cacheRead'] as const;
const samePrices = (a: ModelPrices, b: ModelPrices): boolean => FIELDS.every((f) => a[f] === b[f]);
const sameOrNone = (a: ModelPrices | undefined, b: ModelPrices | null): boolean =>
  (a === undefined || b === null ? a === undefined && b === null : samePrices(a, b));
// Un id lu dans un transcript tiers ne doit jamais tomber sur une propriété héritée (`constructor`).
const own = <T>(rec: Record<string, T>, key: string): T | undefined =>
  (Object.hasOwn(rec, key) ? rec[key] : undefined);

// Seul `"fast"` change de barème ; un modèle sans tarif rapide rend undefined,
// donc un coût inconnu, jamais le tarif normal.
function pricesFor(lk: Lookup, norm: string, at: string | undefined, speed: unknown): ModelPrices | undefined {
  const when = at ?? new Date().toISOString();
  return speed === 'fast' ? lk.fastAt(norm, when) : lk.priceAt(norm, when);
}

/** Libellé lisible (« Opus 5.5 ») d'un id canonique ; l'id tel quel hors forme. */
export function deriveLabel(id: string): string {
  const m = id.match(/^claude-(opus|sonnet|haiku|fable|mythos)-(\d+)(?:-(\d+))?/);
  if (!m) return id;
  const familyRaw = m[1] ?? '';
  const family = familyRaw.charAt(0).toUpperCase() + familyRaw.slice(1);
  return m[3] !== undefined ? `${family} ${m[2]}.${m[3]}` : `${family} ${m[2]}`;
}

/**
 * La formule de coût du produit : cache 1h à 2× input, 5m au tarif
 * cacheCreate, le reste linéaire. Modèle inconnu → usd null, JAMAIS un zéro
 * silencieux (le tarif d'un modèle qu'on ne connaît pas ne s'invente pas).
 * `at` = horodatage ISO du message : le barème appliqué est celui en vigueur à
 * cette date ; sans date, le tarif courant.
 */
function costWith(
  lk: Lookup,
  usage: RawUsage,
  model: string | null | undefined,
  at?: string,
): CostResult {
  const norm = normalizeModel(model);
  if (norm !== null && own(ZERO_COST, norm) !== undefined) return { usd: 0, known: true, model: norm };
  // `usage` vient d'un JSONL écrit par un tiers : `normalizeEvent` écarte un non-objet mais pas ses
  // champs, et `"cache_creation": null`, du JSON valide, faisait LEVER cette fonction. Le serveur
  // calcule son coût ici lui aussi : sans ces deux gardes, la panne le toucherait.
  const u: RawUsage = isRecord(usage) ? usage : {};
  const base = norm !== null ? pricesFor(lk, norm, at, u.speed) : undefined;
  if (norm === null || base === undefined) return { usd: null, known: false, model: norm };
  const long = own(lk.long, norm);
  const prompt = countOrZero(u.input_tokens) + countOrZero(u.cache_creation_input_tokens) + countOrZero(u.cache_read_input_tokens);
  const p = long !== undefined && prompt > long.above ? long.prices : base;

  const cc = isRecord(u.cache_creation) ? u.cache_creation : undefined;
  // Un champ brut qui n'est pas un compte (chaîne, Infinity, négatif, décimal)
  // coûte zéro, comme il compte zéro jeton dans usage.ts : le coût lit la MÊME
  // garde que les compteurs, jamais une conversion implicite qui facture un texte.
  const ccTotal = countOrZero(u.cache_creation_input_tokens);
  const cc1h = countOrZero(cc?.ephemeral_1h_input_tokens);
  const cc5m = cc !== undefined ? countOrZero(cc.ephemeral_5m_input_tokens) : ccTotal; // sans split : tout en 5m
  const usd =
    countOrZero(u.input_tokens) * p.input +
    countOrZero(u.output_tokens) * p.output +
    cc5m * p.cacheCreate +
    cc1h * (p.input * 2) +
    countOrZero(u.cache_read_input_tokens) * p.cacheRead;
  return { usd, known: true, model: norm };
}

/** Un objet exploitable par accès de champ — un tableau en est un, et se
 *  comporte comme un objet sans les champs attendus (donc zéro), ce qui est
 *  exactement le repli voulu. `null` n'en est pas un, malgré son `typeof`. */
function isRecord(v: unknown): v is RawUsage & Record<string, never> {
  return typeof v === 'object' && v !== null;
}

export type PricingKind = 'tarife' | 'zero-voulu' | 'inconnu';

/** Comment `model` est tarifé à l'instant `at` — la contrepartie qualitative
 *  de computeCost, qui ne rend qu'un montant. Un 'zero-voulu' est un 0 $
 *  inscrit dans ZERO_COST ; un 'inconnu' est un tarif qu'on ne connaît pas et
 *  qu'on n'invente pas. */
function kindWith(
  lk: Lookup, model: string | null | undefined, at: string | undefined, speed: string | null | undefined,
): PricingKind {
  const norm = normalizeModel(model);
  if (norm === null) return 'inconnu';
  if (own(ZERO_COST, norm) !== undefined) return 'zero-voulu';
  return pricesFor(lk, norm, at, speed) === undefined ? 'inconnu' : 'tarife';
}

export interface PriceTableEntry {
  model: string;
  /** Libellé lisible (« Opus 5 ») et fenêtre de contexte — les deux champs que
   *  la pastille temps réel consomme : la table moteur les porte pour être
   *  l'autorité tarifaire de TOUT le produit. */
  label: string;
  maxInput: number;
  current: ModelPrices;
  history: PricePeriod[];
  /** Tarif du mode rapide ; null pour un modèle qui n'en a pas. */
  fast: ModelPrices | null;
  /** Tarif des prompts de plus de `above` jetons ; null pour un modèle au prix unique. */
  longPrompt: LongPromptPrices | null;
  /** Présent quand le tarif courant vient de la page des tarifs d'Anthropic. */
  adopted: AdoptionMark | null;
}

export interface PriceTable {
  source: 'netgain-table-embarquee';
  /** USD par jeton (3e-6 = 3 $ le million). */
  unit: 'usd-par-jeton';
  entries: PriceTableEntry[];
  zeroCost: { model: string; reason: string }[];
}

interface Bareme {
  prices: Record<string, ModelPrices>;
  history: Record<string, PricePeriod[]>;
  info: Record<string, { label: string; maxInput: number }>;
  marks: Record<string, AdoptionMark>;
  fast: Record<string, ModelPrices>;
  long: Record<string, LongPromptPrices>;
}

// La table embarquée garde le dernier mot : une adoption ne s'applique que tant
// qu'elle couvre un vide (modèle absent) ou le tarif exact qu'elle remplaçait.
function mergeAdopted(adopted: AdoptedPrices): Bareme {
  const prices: Record<string, ModelPrices> = { ...PRICES };
  const history: Record<string, PricePeriod[]> = {};
  const info = { ...MODEL_INFO };
  const marks: Record<string, AdoptionMark> = {};
  const fast: Record<string, ModelPrices> = { ...FAST_PRICES };
  const long: Record<string, LongPromptPrices> = { ...LONG_PROMPT_PRICES };
  for (const [model, list] of Object.entries(adopted)) {
    const ordered = [...list].sort((a, b) => (a.from ?? '').localeCompare(b.from ?? ''));
    for (const a of ordered) {
      const current = own(prices, model);
      if (a.from === null) {
        if (own(PRICES, model) !== undefined) continue;
        info[model] = { label: deriveLabel(model), maxInput: a.maxInput };
        if (a.fast !== undefined) fast[model] = a.fast;
        if (a.longPrompt !== undefined) long[model] = a.longPrompt;
      } else {
        if (current === undefined || a.replaces === null || !samePrices(current, a.replaces)) continue;
        const currentFast = own(fast, model);
        if (a.fast !== undefined && !sameOrNone(currentFast, a.replacesFast ?? null)) continue;
        history[model] = [...(own(history, model) ?? []),
          { until: a.from, prices: current, ...(currentFast !== undefined && { fast: currentFast }) }];
        if (a.fast !== undefined) fast[model] = a.fast;
      }
      prices[model] = a.prices;
      marks[model] = { source: a.source, adoptedAt: a.adoptedAt, from: a.from };
    }
  }
  return { prices, history, info, marks, fast, long };
}

// Chaque appel rend des copies fraîches : la table de prix ne peut pas être
// altérée depuis l'extérieur.
function tableOf(b: Bareme): PriceTable {
  return {
    source: 'netgain-table-embarquee',
    unit: 'usd-par-jeton',
    entries: Object.entries(b.prices).map(([model, prices]) => {
      const info = own(b.info, model);
      const mark = own(b.marks, model);
      const fast = own(b.fast, model);
      const long = own(b.long, model);
      return {
        model,
        // Un modèle sans descriptif reste visible (libellé = identifiant) ;
        // le test « libellés et fenêtres » rend le cas impossible en pratique.
        label: info?.label ?? model,
        maxInput: info?.maxInput ?? 0,
        current: { ...prices },
        history: (own(b.history, model) ?? []).map((p) =>
          ({ until: p.until, prices: { ...p.prices }, ...(p.fast !== undefined && { fast: { ...p.fast } }) })),
        fast: fast === undefined ? null : { ...fast },
        longPrompt: long === undefined ? null : { above: long.above, prices: { ...long.prices } },
        adopted: mark === undefined ? null : { ...mark },
      };
    }),
    zeroCost: Object.entries(ZERO_COST).map(([model, reason]) => ({ model, reason })),
  };
}

/** Le barème du produit : table embarquée + prix adoptés. Aucune I/O. */
export function createPricing(adopted: AdoptedPrices): Pricing {
  const b = mergeAdopted(adopted);
  const periodAt = (model: string, at: string) => (own(b.history, model) ?? []).find((p) => at < p.until);
  const lk: Lookup = {
    priceAt: (model, at) => {
      const period = periodAt(model, at);
      return period !== undefined ? period.prices : own(b.prices, model);
    },
    fastAt: (model, at) => {
      const period = periodAt(model, at);
      return period !== undefined ? period.fast : own(b.fast, model);
    },
    long: b.long,
  };
  return {
    computeCost: (usage, model, at) => costWith(lk, usage, model, at),
    pricingKindOf: (model, at, speed) => kindWith(lk, model, at, speed),
    priceTable: () => tableOf(b),
  };
}

/** Le barème de la table embarquée seule. */
export const embeddedPricing: Pricing = createPricing({});
/** La formule de coût, sur la table embarquée seule. */
export const computeCost = embeddedPricing.computeCost;
/** La nature du tarif, sur la table embarquée seule. */
export const pricingKindOf = embeddedPricing.pricingKindOf;
/** Le barème appliqué, exposé pour l'affichage et pour la pastille. */
export const priceTable = embeddedPricing.priceTable;
