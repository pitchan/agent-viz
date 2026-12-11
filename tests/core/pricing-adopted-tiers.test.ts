// Un modèle nouveau adopté avec son tarif rapide et son tarif des prompts longs est
// chiffré comme un modèle de la table embarquée qui les porte.
import { expect, test } from 'vitest';
import { createPricing } from '../../src/engine/core/pricing.ts';
import type { AdoptedPrice } from '../../src/engine/core/pricing.ts';

const BASE = { input: 4e-6, output: 2e-5, cacheCreate: 5e-6, cacheRead: 2e-7 };
const RAPIDE = { input: 8e-6, output: 4e-5, cacheCreate: 1e-5, cacheRead: 4e-7 };
const LONG = { above: 200_000, prices: { input: 6e-6, output: 3e-5, cacheCreate: 7.5e-6, cacheRead: 3e-7 } };

function adoption(over: Partial<AdoptedPrice> = {}): AdoptedPrice {
  return {
    prices: BASE, maxInput: 1_000_000, from: null, replaces: null,
    adoptedAt: '2026-12-10T10:00:00.000Z', source: 'anthropic', ...over,
  };
}

test('un message rapide d’un modèle nouveau adopté est chiffré au tarif rapide', () => {
  // Arrange
  const pricing = createPricing({ 'claude-opus-6': [adoption({ fast: RAPIDE })] });

  // Act
  const r = pricing.computeCost({ input_tokens: 1_000_000, speed: 'fast' }, 'claude-opus-6');

  // Assert
  expect(r.known).toBe(true);
  expect(r.usd).toBeCloseTo(8, 12);
});

test('un prompt long d’un modèle nouveau adopté paie le tarif des prompts longs', () => {
  // Arrange
  const pricing = createPricing({ 'claude-opus-6': [adoption({ longPrompt: LONG })] });

  // Act
  const r = pricing.computeCost({ input_tokens: 300_000 }, 'claude-opus-6');

  // Assert
  expect(r.usd).toBeCloseTo(300_000 * 6e-6, 12);
});

test('la table des prix montre le tarif rapide et les prompts longs adoptés', () => {
  // Arrange
  const pricing = createPricing({ 'claude-opus-6': [adoption({ fast: RAPIDE, longPrompt: LONG })] });

  // Act
  const e = pricing.priceTable().entries.find(x => x.model === 'claude-opus-6');

  // Assert
  expect(e).toMatchObject({ fast: RAPIDE, longPrompt: LONG });
});

test('un modèle de la table embarquée garde son tarif rapide, une adoption ne le remplace pas', () => {
  // Arrange
  const pricing = createPricing({ 'claude-opus-5-5': [adoption({ fast: { ...RAPIDE, input: 1 } })] });

  // Act
  const r = pricing.computeCost({ input_tokens: 1_000_000, speed: 'fast' }, 'claude-opus-5-5');

  // Assert
  expect(r.usd).toBeCloseTo(8, 12);
});
