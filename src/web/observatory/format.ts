// format.ts — display helpers for the observatory pages.
//
// Pure functions only, no DOM at import time, so they can be unit-tested.
// formatTokens and modelLabel are NOT redefined here: viz-state.ts already owns
// them and is importable under Node.

import { formatTokens, modelLabel } from '../viz-state.ts';
export { formatTokens, modelLabel };

// Le detail d'evidence d'une recommandation — six bornes basses chiffrees
// (une par regle R1/R5/R6/R7 en jetons, R3/R4 en octets), jamais toutes
// presentes a la fois : chaque regle ne remplit que les siennes.
export interface RecommendationEvidence {
  sessions: unknown[];
  costComplete?: boolean;
  prefixChangeTokens?: number;
  reprocessedTokens?: number;
  subagentTokens?: number;
  tokensAfterLastVerification?: number;
  bytes?: number;
  duplicateBytes?: number;
}

// Une recommandation telle que le classement serveur la rend — jamais
// importee de src/server/ (frontiere navigateur/Node).
// status/statusAt/statusReason facultatifs : decisions-view.ts n'en lit qu'un sous-ensemble.
export interface Recommendation {
  id: number;
  title: string;
  confidence: string;
  action: string | null;
  ruleId: string;
  evidence: RecommendationEvidence;
  estimatedCostUsd: number;
  costBasis: string;
  costAtStatusUsd?: number | null;
  status?: string;
  statusAt?: string | null;
  statusReason?: string | null;
  periodFrom?: string | null;
  periodTo?: string | null;
}

// Fenetre 7/30/90 jours d'un resume — memes champs que WindowOpts (api.ts)
// une fois resolus par le serveur.
export interface Period {
  days: number;
  from: string;
  to: string;
}

export interface SummaryBasis {
  includeMachine: boolean;
  counts: { headless: number; unknown: number; interactive: number };
}

// Le resume /analysis/summary — partage par les trois pages (Conseils,
// Sessions analysees, Jetons & tarifs) via `basisLabel`/`periodHeader`.
export interface Summary {
  period?: Period | null;
  basis?: SummaryBasis | null;
  sessions: number;
  costUsd: number;
  netTokens: number;
  cacheReadTokens: number;
  priceSource: string;
  costComplete?: boolean;
}

// Le message de progression SSE (`analysisScan`) — mêmes cinq champs que
// ScanEventMessage (store.ts, non exportée) ; son seul producteur
// (store.ts, applyScanEvent) les écrit tous à chaque fois.
export interface ScanProgress {
  phase: string;
  total: number;
  scanned: number;
  skipped: number;
  failed: number;
}

export function formatUsd(n: number) {
  return `${n.toFixed(2).replace('.', ',')} $`;
}

export function formatBytes(n: number) {
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1).replace('.', ',')} Mo`;
  if (n >= 1024) return `${Math.round(n / 1024)} Ko`;
  return `${n} o`;
}

// "—" rather than "0 min": a session without timestamps has an unknown
// duration, not a null one.
export function formatDuration(startedAt: string | null | undefined, endedAt: string | null | undefined) {
  if (!startedAt || !endedAt) return '—';
  const ms = Date.parse(endedAt) - Date.parse(startedAt);
  if (Number.isNaN(ms) || ms < 0) return '—';
  const minutes = Math.round(ms / 60000);
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`;
}

const CONFIDENCE_LABELS: Record<string, string> = { fait: 'Fait mesuré', correlation: 'Corrélation', hypothese: 'Hypothèse' };
export function confidenceLabel(c: string) {
  return CONFIDENCE_LABELS[c] || 'Inconnu';
}

const BASIS_LABELS: Record<string, string> = {
  'jetons-mesures': 'jetons mesurés',
  'octets-approx-4o-par-jeton': 'estimé depuis les octets (≈ 4 octets par jeton)',
  'non-chiffre': 'non chiffré',
};
export function costBasisLabel(basis: string) {
  return BASIS_LABELS[basis] || basis;
}

// Bases sans dollar affichable : ni un 0,00 $ (coût jamais calculé, pas mesuré à zéro), ni
// un libellé de « coût partiel » qui laisserait croire à un calcul qui n'a pas eu lieu.
const UNPRICED_BASES = new Set(['non-chiffre']);

// Seule source de vérité pour « cette base n'a pas de coût mesurable » —
// advisor-view.ts (boutons/légendes) et decisionLine (ci-dessous) s'y réfèrent
// tous les deux, plutôt que de retester costBasis chacun à sa façon.
export function isUnpricedBasis(basis: string): boolean {
  return UNPRICED_BASES.has(basis);
}

// When a card's dollars are partial (an unknown model in its sessions), the
// measured quantity leads and the dollars demote to a lower bound. One entry
// per rule, reusing the evidence keys the rules already persist; a rule
// without a quantity (R2) keeps the plain partial wording. Ranking is NOT
// affected: ordering tokens against dollars would break the homogeneity rule,
// so ranking.ts keeps scoring the (lower-bound) dollars.
const LEAD_QUANTITY_BY_RULE: Record<string, ((e: RecommendationEvidence) => string) | undefined> = {
  R1: e => `${formatTokens(e.prefixChangeTokens)} jetons mesurés`,
  R5: e => `${formatTokens(e.reprocessedTokens)} jetons mesurés`,
  R6: e => `${formatTokens(e.subagentTokens)} jetons mesurés`,
  R7: e => `${formatTokens(e.tokensAfterLastVerification)} jetons mesurés`,
  // `?? 0` : type-level seulement — R3/R4/R11 posent toujours ce chiffre quand
  // leur formateur tourne, `bytes`/`duplicateBytes` ne sont facultatifs que
  // parce que les autres regles ne les remplissent jamais.
  R3: e => `${formatBytes(e.bytes ?? 0)} mesurés`,
  R4: e => `${formatBytes(e.duplicateBytes ?? 0)} mesurés`,
  R11: e => `${formatBytes(e.bytes ?? 0)} mesurés`,
};

// La preuve et le résumé ne portent que le booléen `costComplete`, pas sa raison (modèle
// sans tarif ou message au `usage` inexploitable) : la phrase doit rester vraie pour les deux.
const PARTIAL_COST_REASON = 'une part des messages n’a pas pu être tarifée';

export function costLabel(rec: Recommendation) {
  if (isUnpricedBasis(rec.costBasis)) return 'non chiffré';
  if (rec.evidence.costComplete === false) {
    const lead = LEAD_QUANTITY_BY_RULE[rec.ruleId];
    if (lead) {
      return `${lead(rec.evidence)} — dollars incomplets (au moins ${formatUsd(rec.estimatedCostUsd)}`
        + ` : ${PARTIAL_COST_REASON})`;
    }
    return `${formatUsd(rec.estimatedCostUsd)} — ${costBasisLabel(rec.costBasis)}`
      + ` (coût partiel : ${PARTIAL_COST_REASON})`;
  }
  return `${formatUsd(rec.estimatedCostUsd)} — ${costBasisLabel(rec.costBasis)}`;
}

// Heading of a cost-basis block. It exists to tell the reader that the two
// blocks are not comparable — the whole point of ranking them separately.
const BASIS_TITLES: Record<string, string> = {
  'jetons-mesures': 'Chiffré en jetons mesurés',
  'octets-approx-4o-par-jeton': 'Estimé depuis les octets — à ne pas comparer au bloc ci-dessus',
  'non-chiffre': 'Non chiffré — le transcript ne permet pas de mettre un prix sur ces conseils',
};
export function basisTitle(basis: string) {
  return BASIS_TITLES[basis] || basis;
}

/** JJ/MM local time — the observatory is a single-user local tool. */
export function formatDayMonth(iso: string) {
  const d = new Date(iso);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** JJ/MM/AAAA local time — an arbitration can be old, the year matters. */
function formatDayMonthYear(iso: string) {
  return `${formatDayMonth(iso)}/${new Date(iso).getFullYear()}`;
}

// The decision journal: the user's intention in their own words,
// never the machine statuses. Dates and reasons are enforced at write time;
// a hole says so, never guesses.
const DECISION_VERBS: Record<string, string> = { accepted: 'Adopté', ignored: 'Mis en veille', arbitrated: 'Refusé' };
const DECISION_WATCH: Record<string, string> = {
  accepted: 'reviendra si le coût regrossit malgré tout',
  ignored: 'reviendra si le coût regrossit de moitié',
};
// À coût figé nul, « de moitié » ne veut rien dire : la carte revient au
// premier coût (isEligible, ranking.ts).
const ZERO_COST_IGNORED_WATCH = 'reviendra dès qu’un coût apparaît';

// Le seul appelant reel passe un DecidedRecommendation {id, title, costBasis}
// (decisions-view.ts) — repris a l'identique, plus les quatre champs que
// decisionLine lit, facultatifs comme dans la vue locale de cet appelant.
interface DecisionFields {
  id: number;
  title: string;
  status?: string;
  statusAt?: string | null;
  statusReason?: string | null;
  costBasis?: string;
  costAtStatusUsd?: number | null;
}

function decidedWhen(rec: DecisionFields) {
  const verb = DECISION_VERBS[rec.status ?? ''] ?? rec.status;
  return rec.statusAt ? `${verb} le ${formatDayMonthYear(rec.statusAt)}` : `${verb} (date non consignée)`;
}

// One line per journal card: what was decided, when, and either the user's
// reason (a refusal) or the watch that stays armed (adoption, sleep). Un
// non-chiffré ne revient jamais tout seul (isEligible, ranking.ts, exige un
// coût mesuré) : pas de veille à annoncer.
export function decisionLine(rec: DecisionFields) {
  const watch = isUnpricedBasis(rec.costBasis ?? '') ? null
    : rec.status === 'ignored' && rec.costAtStatusUsd === 0 ? ZERO_COST_IGNORED_WATCH
      : DECISION_WATCH[rec.status ?? ''] ?? null;
  const tail = rec.statusReason ?? watch;
  return tail ? `${decidedWhen(rec)} — ${tail}` : decidedWhen(rec);
}

/** Posé sur la carte dont la réponse n'a pas été enregistrée, cause comprise. */
export function decisionErrorLabel(message: string) {
  return `Décision non enregistrée : ${message}`;
}

// Banner of a decided card that crossed its return threshold and surfaced
// again. The percentage needs a usable baseline; a zero at decision time
// makes it undefined, so the banner states the return without inventing one.
export function returnBanner(rec: Recommendation) {
  if (rec.status !== 'accepted' && rec.status !== 'ignored') return '';
  const base = rec.costAtStatusUsd;
  const growth = typeof base === 'number' && base > 0
    ? ` de ${Math.round((rec.estimatedCostUsd / base - 1) * 100)} %` : '';
  return rec.status === 'accepted'
    ? `${decidedWhen(rec)} — le coût a pourtant regrossi${growth} depuis. Le geste a-t-il pris ?`
    : `${decidedWhen(rec)} — le coût a regrossi${growth} depuis.`;
}

/** Every card states its window; a card without one says so, never guesses. */
export function periodLabel(rec: Recommendation) {
  if (!rec.periodFrom || !rec.periodTo) return 'période du constat non enregistrée (re-scanner)';
  return `constaté du ${formatDayMonth(rec.periodFrom)} au ${formatDayMonth(rec.periodTo)}`;
}

// Shared by both observatory pages (Conseils, Sessions analysées): one
// wording for the announced basis, not one per view.
export function basisLabel(basis: SummaryBasis | null | undefined) {
  if (!basis) return '';
  const { counts, includeMachine } = basis;
  const machines = includeMachine
    ? `${counts.headless} machines incluses · ${counts.unknown} indéterminées incluses`
    : `${counts.headless} machines exclues · ${counts.unknown} indéterminées exclues`;
  return `${counts.interactive} sessions humaines · ${machines}`;
}

export function periodHeader(period: Period | null | undefined) {
  if (!period) return '';
  return `Fenêtre : ${period.days} j — du ${formatDayMonth(period.from)} au ${formatDayMonth(period.to)}`;
}

// Le resume du tiroir Conseils, en deux niveaux : une phrase de tete que tout
// le monde comprend, puis le detail etiquete. Pure mise en forme des chiffres du
// resume, aucun calcul.
export function summaryHeadline(summary: Summary | null | undefined) {
  if (!summary || !summary.period) return '';
  return `Sur ${summary.period.days} jours : ${summary.sessions} sessions, `
    + `${formatUsd(summary.costUsd)} de coût équivalent API`;
}

export function summaryDetails(summary: Summary | null | undefined) {
  if (!summary) return '';
  const partiel = summary.costComplete === false ? ` · coût partiel (${PARTIAL_COST_REASON})` : '';
  return `${formatTokens(summary.netTokens)} jetons nets · `
    + `${formatTokens(summary.cacheReadTokens)} relus depuis le cache · `
    + `prix : ${summary.priceSource}${partiel}`;
}

// Live wording for a running scan (SSE events): the answer to "nothing is
// moving" during the seconds between a purge/rescan click and its 'done'.
export function scanProgressLabel(scan: ScanProgress | null | undefined) {
  if (!scan || scan.phase === 'done') return '';
  const handled = (scan.scanned ?? 0) + (scan.skipped ?? 0) + (scan.failed ?? 0);
  return `Analyse en cours — ${handled}/${scan.total ?? 0} sessions`;
}

// ─── « Jetons & tarifs » panel formatters ─────────────────────────────────

// USD per token → per-MTok wording, the unit rate cards are published in.
// Deux décimales, trois quand le prix en a besoin : 0,125 $ arrondi à 0,13 $ serait un prix faux.
export function formatUsdPerMTok(perToken: number) {
  const perMillion = perToken * 1e6;
  const decimals = Number(perMillion.toFixed(2)) === Number(perMillion.toFixed(6)) ? 2 : 3;
  return `${perMillion.toFixed(decimals).replace('.', ',')} $ le million`;
}

export function formatShare(ratio: number) {
  return `${(ratio * 100).toFixed(1).replace('.', ',')} %`;
}

// The pricing panel forbids the false zero: a non-zero amount that would
// display as "0,00 $" shows as "< 0,01 $" instead. formatUsd itself is NOT
// changed — its consumers are part of the frozen instrument display.
export function formatUsdExact(n: number) {
  const s = formatUsd(n);
  return n > 0 && s === '0,00 $' ? '< 0,01 $' : s;
}

// Le mode rapide ne s'affiche que s'il a servi : un tiret plutôt qu'un 0,00 $ qui
// laisserait croire à un coût mesuré. Une ligne au tarif inconnu le redit au lieu
// du tiret : le montant rapide, comme le coût, n'est pas déterminé.
export function fastCostCell(fastUsd: number, pricing: string): string {
  if (pricing === 'inconnu') return 'tarif inconnu';
  return fastUsd > 0 ? formatUsdExact(fastUsd) : '—';
}

export function fastTotalNote(fastUsd: number): string {
  return fastUsd > 0 ? ` dont ${formatUsdExact(fastUsd)} en mode rapide` : '';
}

export function longPromptRatesCell(long: { above: number; prices: { input: number; output: number } } | null): string {
  if (long === null) return '—';
  return `au-delà de ${formatTokens(long.above)} jetons de prompt : ${formatUsdPerMTok(long.prices.input)} entrée / ${formatUsdPerMTok(long.prices.output)} sortie`;
}

export function fastRatesCell(fast: { input: number; output: number } | null): string {
  return fast === null ? '—' : `${formatUsdPerMTok(fast.input)} entrée / ${formatUsdPerMTok(fast.output)} sortie`;
}

// La date seule suffit : l'heure d'un clic n'aide pas à juger un tarif.
export function adoptionNote(mark: { source: string; adoptedAt: string; from: string | null } | null): string {
  return mark === null ? '' : `tarif Anthropic appliqué le ${mark.adoptedAt.slice(0, 10)}`;
}

// Les quatre prix d'un tarif, en dollars par million de jetons : l'unité se dit
// une fois dans la phrase qui les porte, pas quatre.
export function ratesPerMTok(p: { input: number; output: number; cacheCreate: number; cacheRead: number }): string {
  const n = (usdPerToken: number) => (usdPerToken * 1e6).toFixed(2).replace('.', ',');
  return `entrée ${n(p.input)} · sortie ${n(p.output)} · écriture cache ${n(p.cacheCreate)} · relecture cache ${n(p.cacheRead)}`;
}

type Rates = Parameters<typeof ratesPerMTok>[0];

// Le tarif rapide ne se dit que quand la vigie l'a relevé : il a changé, ou le modèle est nouveau.
export function driftRates(d: { official: Rates; embedded: Rates | null; fast?: Rates; embeddedFast?: Rates | null }): string {
  const base = `Anthropic, $ par million : ${ratesPerMTok(d.official)}`
    + (d.embedded ? ` — actuel : ${ratesPerMTok(d.embedded)}` : '');
  if (d.fast === undefined) return base;
  const actuel = d.embeddedFast === undefined ? '' : ` — actuel : ${d.embeddedFast === null ? 'aucun' : ratesPerMTok(d.embeddedFast)}`;
  return `${base} ; mode rapide : ${ratesPerMTok(d.fast)}${actuel}`;
}

export function driftTitle(d: { model: string; kind: 'modele-nouveau' | 'tarif-different' }): string {
  return `${d.kind === 'modele-nouveau' ? 'Nouveau modèle' : 'Tarif changé'} : ${modelLabel(d.model)}`;
}

// En UTC : l'heure du serveur et celle de l'onglet peuvent différer, l'instant non.
export function vigieStatus(checkedAt: string | null, pending: number): string {
  if (checkedAt === null) return 'Tarifs Anthropic pas encore vérifiés depuis le démarrage du serveur.';
  const when = `${checkedAt.slice(0, 10)} ${checkedAt.slice(11, 16)} UTC`;
  return `Tarifs Anthropic vérifiés le ${when} — ${pending === 0 ? 'barème à jour.' : `${pending} tarif(s) en attente.`}`;
}

// Un tarif relevé et pas appliqué dit pourquoi : la fenêtre de contexte manque, ou
// l'application a échoué et le journal du serveur en porte la cause.
export function pendingReason(d: { maxInput: number | null }): string {
  return d.maxInput === null
    ? 'Fenêtre de contexte absente de la page des modèles d’Anthropic : tarif non appliqué.'
    : 'Pas encore appliqué : la cause est dans le journal du serveur.';
}

// Ce que « Vérifier maintenant » a rencontré, ou null quand tout a abouti.
export function checkOutcome(r: { failure: string | null; errors: { model: string; message: string }[] }): string | null {
  if (r.failure !== null) return `Vérification impossible : ${r.failure}`;
  if (r.errors.length === 0) return null;
  return r.errors.map(e => `${modelLabel(e.model)} non appliqué : ${e.message}`).join(' ; ');
}
