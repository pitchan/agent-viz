// Le tarif rapide et le tarif des prompts longs d'une entrée adoptée : facultatifs,
// mais refusés avec leur raison quand ils sont hors forme.
import { expect, test } from 'vitest';
import { parseAdoptedPrices } from '../../src/engine/core/adopted-prices.ts';

const P = { input: 4e-6, output: 2e-5, cacheCreate: 5e-6, cacheRead: 2e-7 };
const entree = (over: Record<string, unknown> = {}) => ({
  prices: P, maxInput: 1_000_000, from: null, replaces: null,
  adoptedAt: '2026-12-10T10:00:00.000Z', source: 'anthropic', ...over,
});

test('un tarif rapide et des prompts longs bien formés sont rendus', () => {
  // Arrange
  const json = { 'claude-opus-6': [entree({ fast: P, longPrompt: { above: 200_000, prices: P } })] };

  // Act
  const r = parseAdoptedPrices(json, 'prices.json');

  // Assert
  expect(r['claude-opus-6']?.[0]).toMatchObject({ fast: P, longPrompt: { above: 200_000, prices: P } });
});

test('une entrée sans tarif rapide ni prompts longs n’en porte aucun', () => {
  // Arrange
  const json = { 'claude-opus-6': [entree()] };

  // Act
  const r = parseAdoptedPrices(json, 'prices.json');

  // Assert
  expect(r['claude-opus-6']?.[0]).not.toHaveProperty('fast');
  expect(r['claude-opus-6']?.[0]).not.toHaveProperty('longPrompt');
});

test('un tarif rapide hors forme est refusé', () => {
  // Arrange
  const json = { 'claude-opus-6': [entree({ fast: { ...P, output: 'cher' } })] };

  // Act
  const act = () => parseAdoptedPrices(json, 'prices.json');

  // Assert
  expect(act).toThrow(/claude-opus-6\[0\] : fast/);
});

test('un seuil de prompts longs qui n’est pas un entier > 0 est refusé', () => {
  // Arrange
  const json = { 'claude-opus-6': [entree({ longPrompt: { above: 0, prices: P } })] };

  // Act
  const act = () => parseAdoptedPrices(json, 'prices.json');

  // Assert
  expect(act).toThrow(/claude-opus-6\[0\] : longPrompt/);
});

test('un tarif rapide sur un changement de tarif est refusé : seul un modèle nouveau en porte', () => {
  // Arrange
  const json = { 'claude-opus-5': [entree({ from: '2026-12-01T00:00:00.000Z', replaces: P, fast: P })] };

  // Act
  const act = () => parseAdoptedPrices(json, 'prices.json');

  // Assert
  expect(act).toThrow(/modèle nouveau/);
});

test('un tarif rapide sur un changement de tarif est rendu avec le tarif rapide qu’il remplace', () => {
  // Arrange
  const json = { 'claude-opus-5': [entree({ from: '2026-12-01T00:00:00.000Z', replaces: P, fast: P, replacesFast: null })] };

  // Act
  const r = parseAdoptedPrices(json, 'prices.json');

  // Assert
  expect(r['claude-opus-5']?.[0]).toMatchObject({ fast: P, replacesFast: null });
});

test('un tarif rapide remplacé hors forme est refusé', () => {
  // Arrange
  const json = { 'claude-opus-5': [entree({ from: '2026-12-01T00:00:00.000Z', replaces: P, fast: P, replacesFast: { ...P, input: -1 } })] };

  // Act
  const act = () => parseAdoptedPrices(json, 'prices.json');

  // Assert
  expect(act).toThrow(/claude-opus-5\[0\] : replacesFast/);
});

test('des prompts longs sur un changement de tarif restent refusés', () => {
  // Arrange
  const json = { 'claude-opus-5': [entree({ from: '2026-12-01T00:00:00.000Z', replaces: P, longPrompt: { above: 200_000, prices: P } })] };

  // Act
  const act = () => parseAdoptedPrices(json, 'prices.json');

  // Assert
  expect(act).toThrow(/modèle nouveau/);
});
