// Adopter un modèle nouveau écrit aussi son tarif rapide et son tarif des prompts longs.
import { expect, test } from 'vitest';
import { createPriceAdoption } from '../../src/server/price-adoption.ts';
import type { AdoptedPrices } from '../../src/engine/core/pricing.ts';

const P = { input: 4e-6, output: 2e-5, cacheCreate: 5e-6, cacheRead: 2e-7 };
const RAPIDE = { input: 8e-6, output: 4e-5, cacheCreate: 1e-5, cacheRead: 4e-7 };
const LONG = { above: 200_000, prices: RAPIDE };

test('le tarif rapide et les prompts longs relevés passent dans le fichier', async () => {
  // Arrange
  const ecrit: AdoptedPrices[] = [];
  const adoption = createPriceAdoption({
    forgetDrift: () => {},
    read: async () => ({}),
    write: async (a) => { ecrit.push(a); },
    apply: () => {},
    now: () => new Date('2026-12-10T12:00:00.000Z'),
  });

  // Act
  await adoption.adopt({
    model: 'claude-opus-6', kind: 'modele-nouveau', official: P, embedded: null,
    maxInput: 1_000_000, firstSeenAt: '2026-12-10T00:00:00.000Z', fast: RAPIDE, longPrompt: LONG,
  });

  // Assert
  expect(ecrit[0]?.['claude-opus-6']?.[0]).toMatchObject({ fast: RAPIDE, longPrompt: LONG });
});

test('un tarif rapide changé sur un modèle connu est daté et garde le tarif rapide qu’il remplace', async () => {
  // Arrange
  const ecrit: AdoptedPrices[] = [];
  const adoption = createPriceAdoption({
    forgetDrift: () => {},
    read: async () => ({}),
    write: async (a) => { ecrit.push(a); },
    apply: () => {},
    now: () => new Date('2026-12-10T12:00:00.000Z'),
  });

  // Act
  await adoption.adopt({
    model: 'claude-opus-4-8', kind: 'tarif-different', official: P, embedded: P,
    maxInput: 1_000_000, firstSeenAt: '2026-12-09T00:00:00.000Z', fast: RAPIDE, embeddedFast: null,
  });

  // Assert
  expect(ecrit[0]?.['claude-opus-4-8']?.[0]).toMatchObject({
    from: '2026-12-09T00:00:00.000Z', replaces: P, fast: RAPIDE, replacesFast: null,
  });
});

test('l’adoption d’un tarif rapide rend ce tarif rapide à l’appelant', async () => {
  // Arrange
  const adoption = createPriceAdoption({
    forgetDrift: () => {}, read: async () => ({}), write: async () => {}, apply: () => {},
    now: () => new Date('2026-12-10T12:00:00.000Z'),
  });

  // Act
  const r = await adoption.adopt({
    model: 'claude-opus-4-8', kind: 'tarif-different', official: P, embedded: P,
    maxInput: 1_000_000, firstSeenAt: '2026-12-09T00:00:00.000Z', fast: RAPIDE, embeddedFast: P,
  });

  // Assert
  expect(r).toEqual({ model: 'claude-opus-4-8', kind: 'tarif-different', from: '2026-12-09T00:00:00.000Z', prices: P, fast: RAPIDE });
});
