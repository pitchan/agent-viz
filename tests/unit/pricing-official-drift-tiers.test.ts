// Un modèle nouveau emporte, avec son tarif de base, le tarif rapide et le tarif des
// prompts longs que la page lui donne.
import { afterEach, expect, test } from 'vitest';
import { _internals } from '../../src/server/pricing.ts';
import { applyAdoptedPrices } from '../../src/server/pricing-state.ts';
import type { ModelPrices } from '../../src/engine/core/pricing.ts';

const OPUS_6: ModelPrices = { input: 6e-6, output: 3e-5, cacheCreate: 7.5e-6, cacheRead: 6e-7 };
const OPUS_6_RAPIDE: ModelPrices = { input: 1.2e-5, output: 6e-5, cacheCreate: 1.5e-5, cacheRead: 1.2e-6 };
const OPUS_6_LONG = { above: 200_000, prices: { input: 1.2e-5, output: 6e-5, cacheCreate: 1.5e-5, cacheRead: 1.2e-6 } };

afterEach(() => applyAdoptedPrices({}));

test('un modèle nouveau porte le tarif rapide et le tarif des prompts longs de la page', () => {
  // Arrange
  const officiel = new Map([['claude-opus-6', OPUS_6]]);
  const tiers = { fast: new Map([['claude-opus-6', OPUS_6_RAPIDE]]), longPrompt: new Map([['claude-opus-6', OPUS_6_LONG]]) };

  // Act
  const drifts = _internals.officialDrift(officiel, new Map([['claude-opus-6', 1_000_000]]), tiers);

  // Assert
  expect(drifts[0]).toMatchObject({ kind: 'modele-nouveau', fast: OPUS_6_RAPIDE, longPrompt: OPUS_6_LONG });
});

test('un modèle nouveau sans tarif rapide ni prompts longs n’en porte aucun', () => {
  // Arrange
  const officiel = new Map([['claude-opus-6', OPUS_6]]);
  const tiers = { fast: new Map(), longPrompt: new Map() };

  // Act
  const drifts = _internals.officialDrift(officiel, new Map([['claude-opus-6', 1_000_000]]), tiers);

  // Assert
  expect(drifts[0]).not.toHaveProperty('fast');
  expect(drifts[0]).not.toHaveProperty('longPrompt');
});

// Opus 4.8 porte, dans la table embarquée, le même tarif de base et un tarif rapide à 10 $ / 50 $.
const OPUS_48: ModelPrices = { input: 5e-6, output: 2.5e-5, cacheCreate: 6.25e-6, cacheRead: 5e-7 };
const OPUS_48_RAPIDE: ModelPrices = { input: 1e-5, output: 5e-5, cacheCreate: 1.25e-5, cacheRead: 1e-6 };
const OPUS_48_RAPIDE_NEUF: ModelPrices = { input: 1.2e-5, output: 6e-5, cacheCreate: 1.5e-5, cacheRead: 1.2e-6 };
const pageAvecRapide = (model: string, fast: ModelPrices) =>
  ({ fast: new Map([[model, fast]]), longPrompt: new Map() });

test('un tarif rapide changé sur un modèle connu est une dérive, avec le tarif rapide actuel', () => {
  // Arrange
  const officiel = new Map([['claude-opus-4-8', OPUS_48]]);

  // Act
  const drifts = _internals.officialDrift(officiel, new Map(), pageAvecRapide('claude-opus-4-8', OPUS_48_RAPIDE_NEUF));

  // Assert
  expect(drifts).toEqual([{
    model: 'claude-opus-4-8', kind: 'tarif-different', official: OPUS_48, embedded: OPUS_48,
    maxInput: 1_000_000, fast: OPUS_48_RAPIDE_NEUF, embeddedFast: OPUS_48_RAPIDE,
  }]);
});

test('un tarif rapide donné à un modèle connu qui n’en avait pas est une dérive', () => {
  // Arrange
  const officiel = new Map([['claude-opus-4-7', OPUS_48]]);

  // Act
  const drifts = _internals.officialDrift(officiel, new Map(), pageAvecRapide('claude-opus-4-7', OPUS_48_RAPIDE));

  // Assert
  expect(drifts[0]).toMatchObject({ kind: 'tarif-different', fast: OPUS_48_RAPIDE, embeddedFast: null });
});

test('un tarif rapide identique sur un modèle connu n’est pas une dérive', () => {
  // Arrange
  const officiel = new Map([['claude-opus-4-8', OPUS_48]]);

  // Act
  const drifts = _internals.officialDrift(officiel, new Map(), pageAvecRapide('claude-opus-4-8', OPUS_48_RAPIDE));

  // Assert
  expect(drifts).toEqual([]);
});

test('un tarif de base changé sans changement du tarif rapide ne porte pas de tarif rapide', () => {
  // Arrange
  const officiel = new Map([['claude-opus-4-8', { ...OPUS_48, input: 6e-6 }]]);

  // Act
  const drifts = _internals.officialDrift(officiel, new Map(), pageAvecRapide('claude-opus-4-8', OPUS_48_RAPIDE));

  // Assert
  expect(drifts[0]).not.toHaveProperty('fast');
  expect(drifts[0]).not.toHaveProperty('embeddedFast');
});

test('le tarif rapide comparé est celui en vigueur à la date demandée', () => {
  // Arrange
  applyAdoptedPrices({ 'claude-opus-4-8': [{
    prices: OPUS_48, maxInput: 1_000_000, from: '2026-12-01T00:00:00.000Z', replaces: OPUS_48,
    adoptedAt: '2026-12-01T00:00:00.000Z', source: 'anthropic', fast: OPUS_48_RAPIDE_NEUF, replacesFast: OPUS_48_RAPIDE,
  }] });
  const officiel = new Map([['claude-opus-4-8', OPUS_48]]);

  // Act
  const avant = _internals.officialDrift(officiel, new Map(), pageAvecRapide('claude-opus-4-8', OPUS_48_RAPIDE_NEUF), '2026-11-30T00:00:00.000Z');

  // Assert
  expect(avant[0]).toMatchObject({ fast: OPUS_48_RAPIDE_NEUF, embeddedFast: OPUS_48_RAPIDE });
});
