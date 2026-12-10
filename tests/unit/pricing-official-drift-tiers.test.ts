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
