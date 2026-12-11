'use strict';
// Lecture des deux pages officielles d'Anthropic que la vigie des tarifs consulte,
// dans leur version Markdown. Module pur : le texte arrive en paramètre, le réseau
// vit dans pricing.ts. Une page dont la forme a changé est une erreur nommée : un
// tableau illisible ne doit jamais se lire comme « aucun écart ».

import { normalizeModel } from '../engine/core/pricing.ts';
import type { LongPromptPrices, ModelPrices } from '../engine/core/pricing.ts';

const cellsOf = (line: string): string[] => line.split('|').slice(1, -1).map(c => c.trim());

// « Claude Opus 5.5 ([limited availability](…)) » → claude-opus-5-5. Une ligne qui
// n'a pas cette forme n'est pas un modèle que la vigie sait nommer : elle est ignorée.
// « (for prompts up to 100,000 tokens) » est le tarif de base d'un modèle tarifé par longueur
// de prompt ; sa ligne « over » n'a pas cette forme et reste hors de la vigie.
function idOfName(cell: string): string | null {
  const name = cell.replace(/\(\[[^\]]*\]\([^)]*\)\)/g, '').replace(/\(for prompts up to [\d,]+ tokens\)/, '').trim();
  return idOfPlainName(name);
}

function idOfPlainName(name: string): string | null {
  const m = /^Claude ([A-Z][a-z]+) (\d+)(?:\.(\d+))?$/.exec(name);
  if (!m) return null;
  return `claude-${m[1]!.toLowerCase()}-${m[2]}${m[3] === undefined ? '' : `-${m[3]}`}`;
}

// « Claude Haiku 5.5 (for prompts over 100,000 tokens) » → le modèle et son seuil.
function longPromptOfName(cell: string): { id: string; above: number } | null {
  const m = /^(.*) \(for prompts over ([\d,]+) tokens\)$/.exec(cell.trim());
  const id = m ? idOfPlainName(m[1]!.trim()) : null;
  return m && id !== null ? { id, above: Number(m[2]!.replace(/,/g, '')) } : null;
}

// « $0.20 / MTok<sup>2</sup> » ou « $16 USD / MTok » → dollars par jeton ; toPrecision
// ôte le bruit flottant de la division (0.2 / 1e6).
function perToken(cell: string): number | null {
  const m = /^\$([\d.]+)(?: USD)? \/ MTok/.exec(cell);
  return m ? Number((Number(m[1]) / 1e6).toPrecision(12)) : null;
}

const round = (n: number): number => Number(n.toPrecision(12));

interface PricingRow { name: string; prices: ModelPrices }

// Les lignes du premier tableau de « ## Model pricing » dont les quatre tarifs se lisent.
function pricingRows(markdown: string): PricingRow[] {
  const lines = markdown.split(/\r?\n/);
  const section = lines.findIndex(l => l.trim() === '## Model pricing');
  const header = section < 0 ? -1 : lines.findIndex((l, i) => i > section && l.startsWith('| Model'));
  if (header < 0) throw new Error('page des tarifs : tableau des tarifs introuvable sous « ## Model pricing »');
  const cols = cellsOf(lines[header]!);
  const col = (label: string): number => {
    const i = cols.findIndex(c => c.startsWith(label));
    if (i < 0) throw new Error(`page des tarifs : colonne « ${label} » introuvable dans le tableau des tarifs`);
    return i;
  };
  const at = { input: col('Base input'), w5m: col('5m cache writes'), w1h: col('1h cache writes'), read: col('Cache hits'), output: col('Output') };

  const rows: PricingRow[] = [];
  // La ligne après l'en-tête est le séparateur ; le tableau finit à la première ligne sans « | ».
  for (let i = header + 2; i < lines.length && lines[i]!.startsWith('|'); i++) {
    const cells = cellsOf(lines[i]!);
    const input = perToken(cells[at.input] ?? '');
    const cacheCreate = perToken(cells[at.w5m] ?? '');
    const w1h = perToken(cells[at.w1h] ?? '');
    const cacheRead = perToken(cells[at.read] ?? '');
    const output = perToken(cells[at.output] ?? '');
    if (input === null || cacheCreate === null || w1h === null || cacheRead === null || output === null) continue;
    // La formule de coût chiffre l'écriture 1 h à 2 × l'entrée : un modèle qui s'en écarte
    // serait mal chiffré, il n'entre pas.
    if (Math.abs(w1h - 2 * input) > input * 1e-9) continue;
    rows.push({ name: cells[0] ?? '', prices: { input, output, cacheCreate, cacheRead } });
  }
  return rows;
}

/** Les quatre tarifs par modèle, lus dans le premier tableau de « ## Model pricing ». */
export function parsePricingPage(markdown: string): Map<string, ModelPrices> {
  const prices = new Map<string, ModelPrices>();
  for (const row of pricingRows(markdown)) {
    const id = idOfName(row.name);
    if (id !== null) prices.set(id, row.prices);
  }
  if (prices.size === 0) throw new Error('page des tarifs : aucune ligne de modèle lisible dans le tableau des tarifs');
  return prices;
}

/** Le tarif des prompts longs, lu dans les lignes « (for prompts over N tokens) » du même tableau. */
export function parseLongPromptPricing(markdown: string): Map<string, LongPromptPrices> {
  const out = new Map<string, LongPromptPrices>();
  for (const row of pricingRows(markdown)) {
    const long = longPromptOfName(row.name);
    if (long !== null) out.set(long.id, { above: long.above, prices: row.prices });
  }
  return out;
}

/** Entrée et sortie du mode rapide : la page ne donne que ces deux tarifs. */
export interface FastRates { input: number; output: number }

/** Le tableau de la section « ### Fast mode pricing ». Sans section, aucun modèle n'a de mode rapide. */
export function parseFastModePricing(markdown: string): Map<string, FastRates> {
  const lines = markdown.split(/\r?\n/);
  const section = lines.findIndex(l => l.trim() === '### Fast mode pricing');
  const out = new Map<string, FastRates>();
  if (section < 0) return out;
  const next = lines.findIndex((l, i) => i > section && /^#{2,3} /.test(l));
  const end = next < 0 ? lines.length : next;
  const header = lines.findIndex((l, i) => i > section && i < end && l.startsWith('| Model'));
  const cols = header < 0 ? [] : cellsOf(lines[header]!);
  const input = cols.indexOf('Input');
  const output = cols.indexOf('Output');
  if (input < 0 || output < 0) throw new Error('page des tarifs : tableau « Model | Input | Output » introuvable sous « ### Fast mode pricing » (mode rapide)');
  for (let i = header + 2; i < end && lines[i]!.startsWith('|'); i++) {
    const cells = cellsOf(lines[i]!);
    const id = idOfPlainName(cells[0] ?? '');
    const inp = perToken(cells[input] ?? '');
    const outp = perToken(cells[output] ?? '');
    if (id !== null && inp !== null && outp !== null) out.set(id, { input: inp, output: outp });
  }
  if (out.size === 0) throw new Error('page des tarifs : aucune ligne lisible dans le tableau du mode rapide');
  return out;
}

/** Les barèmes qu'un modèle peut porter en plus de son tarif de base. */
export interface OfficialTiers {
  fast: ReadonlyMap<string, ModelPrices>;
  longPrompt: ReadonlyMap<string, LongPromptPrices>;
}

// La page applique au mode rapide les multiplicateurs de cache du tarif de base : le cache
// suit le rapport entre l'entrée rapide et l'entrée de base. Sans tarif de base, il ne se
// calcule pas et le modèle reste sans tarif rapide.
export function officialTiers(markdown: string, base: ReadonlyMap<string, ModelPrices>): OfficialTiers {
  const fast = new Map<string, ModelPrices>();
  for (const [id, rates] of parseFastModePricing(markdown)) {
    const b = base.get(id);
    if (b === undefined) continue;
    const k = rates.input / b.input;
    fast.set(id, { input: rates.input, output: rates.output, cacheCreate: round(b.cacheCreate * k), cacheRead: round(b.cacheRead * k) });
  }
  return { fast, longPrompt: parseLongPromptPricing(markdown) };
}

// « 1M tokens » → 1 000 000 ; « 200K tokens » → 200 000.
function windowOf(cell: string): number | null {
  const m = /^([\d.]+)([KM]) tokens$/.exec(cell);
  return m ? Number(m[1]) * (m[2] === 'M' ? 1_000_000 : 1_000) : null;
}

/** Fenêtre de contexte par identifiant canonique, lue dans le tableau « Compare models ». */
export function parseModelsPage(markdown: string): Map<string, number> {
  const lines = markdown.split(/\r?\n/);
  const idLine = lines.find(l => l.startsWith('| Claude API ID'));
  const windowLine = lines.find(l => /^\| \[?Context window/.test(l));
  if (!idLine || !windowLine) throw new Error('page des modèles : lignes « Claude API ID » et fenêtre de contexte introuvables');
  const ids = cellsOf(idLine).slice(1);
  const windows = cellsOf(windowLine).slice(1);
  const out = new Map<string, number>();
  ids.forEach((cell, i) => {
    const id = normalizeModel(cell.replace(/`/g, ''));
    const w = windowOf(windows[i] ?? '');
    if (id !== null && w !== null) out.set(id, w);
  });
  return out;
}
