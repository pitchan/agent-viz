import path from 'node:path';
import type { AdoptedPrice, AdoptedPrices, LongPromptPrices, ModelPrices } from './pricing.ts';

/** Le fichier des prix adoptés, à côté de la base de l'observatoire. */
export function adoptedPricesPath(home: string): string {
  return path.join(home, '.agent-viz', 'prices.json');
}

export type ReadText = (file: string, encoding: 'utf8') => Promise<string>;

// Absent = aucune adoption encore faite, un état normal. Toute autre panne,
// et tout contenu hors forme, remonte : un prix ne se devine pas.
export async function readAdoptedPrices(file: string, readFile: ReadText): Promise<AdoptedPrices> {
  let text: string;
  try {
    text = await readFile(file, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return {};
    throw err;
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (err) {
    throw new Error(`${file} : JSON invalide (${err instanceof Error ? err.message : String(err)})`);
  }
  return parseAdoptedPrices(json, file);
}

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isRate = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const isIso = (v: unknown): v is string => typeof v === 'string' && !Number.isNaN(Date.parse(v));

function pricesOf(v: unknown): ModelPrices | null {
  if (!isObj(v)) return null;
  const { input, output, cacheCreate, cacheRead } = v;
  if (!isRate(input) || !isRate(output) || !isRate(cacheCreate) || !isRate(cacheRead)) return null;
  return { input, output, cacheCreate, cacheRead };
}

const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v > 0;

function longPromptOf(v: unknown): LongPromptPrices | null {
  if (!isObj(v) || !isCount(v.above)) return null;
  const prices = pricesOf(v.prices);
  return prices === null ? null : { above: v.above, prices };
}

function entryOf(v: unknown, where: string): AdoptedPrice {
  const fail = (why: string): never => { throw new Error(`${where} : ${why}`); };
  if (!isObj(v)) return fail('entrée qui n’est pas un objet');
  const prices = pricesOf(v.prices) ?? fail('prices : quatre tarifs finis ≥ 0 attendus');
  const maxInput = v.maxInput;
  if (!isCount(maxInput)) return fail('maxInput : entier > 0 attendu');
  const from = v.from;
  if (from !== null && !isIso(from)) return fail('from : null ou date ISO attendu');
  const replaces = v.replaces === null ? null : (pricesOf(v.replaces) ?? fail('replaces : null ou quatre tarifs attendus'));
  if ((from === null) !== (replaces === null)) fail('from et replaces sont tous deux null (modèle nouveau) ou tous deux renseignés');
  const adoptedAt = v.adoptedAt;
  if (!isIso(adoptedAt)) return fail('adoptedAt : date ISO attendue');
  if (v.source !== 'anthropic') fail('source : « anthropic » attendue');
  const fast = v.fast === undefined ? undefined : (pricesOf(v.fast) ?? fail('fast : quatre tarifs finis ≥ 0 attendus'));
  const longPrompt = v.longPrompt === undefined ? undefined
    : (longPromptOf(v.longPrompt) ?? fail('longPrompt : { above: entier > 0, prices: quatre tarifs } attendu'));
  const replacesFast = v.replacesFast === undefined || v.replacesFast === null ? v.replacesFast
    : (pricesOf(v.replacesFast) ?? fail('replacesFast : null ou quatre tarifs attendus'));
  // Le barème n'applique les prompts longs qu'à un modèle nouveau, et un tarif rapide daté
  // seulement s'il dit lequel il remplace : sans cela, ils seraient ignorés.
  if (from !== null && longPrompt !== undefined) fail('longPrompt ne va qu’avec un modèle nouveau (from null)');
  if (from !== null && fast !== undefined && replacesFast === undefined) fail('fast sur un changement de tarif exige replacesFast ; sinon, il ne va qu’avec un modèle nouveau (from null)');
  if (from === null && replacesFast !== undefined) fail('replacesFast ne va qu’avec un changement de tarif (from renseigné)');
  if (fast === undefined && replacesFast !== undefined) fail('replacesFast ne va qu’avec fast');
  return {
    prices, maxInput, from, replaces, adoptedAt, source: 'anthropic',
    ...(fast !== undefined && { fast }),
    ...(replacesFast !== undefined && { replacesFast }),
    ...(longPrompt !== undefined && { longPrompt }),
  };
}

export function parseAdoptedPrices(json: unknown, origin: string): AdoptedPrices {
  if (!isObj(json)) throw new Error(`${origin} : un objet { modèle: [entrées] } est attendu`);
  const out: Record<string, AdoptedPrice[]> = {};
  for (const [model, list] of Object.entries(json)) {
    if (FORBIDDEN_KEYS.has(model)) throw new Error(`${origin} : clé réservée ${model}`);
    if (!Array.isArray(list)) throw new Error(`${origin} : ${model} : liste d’entrées attendue`);
    out[model] = list.map((e: unknown, i) => entryOf(e, `${origin} : ${model}[${i}]`));
  }
  return out;
}
