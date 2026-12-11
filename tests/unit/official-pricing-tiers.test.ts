// Les deux barèmes que la page des tarifs d'Anthropic porte en plus du tarif de base :
// le mode rapide, dans sa section, et les prompts longs, dans le tableau principal.
import { expect, test } from 'vitest';
import { officialTiers, parseFastModePricing, parseLongPromptPricing } from '../../src/server/official-pricing.ts';
import type { ModelPrices } from '../../src/engine/core/pricing.ts';

const TABLEAU_PRINCIPAL = [
  '## Model pricing',
  '',
  '| Model | Base input tokens | 5m cache writes | 1h cache writes | Cache hits and refreshes | Output tokens |',
  '| :-- | :-- | :-- | :-- | :-- | :-- |',
  '| Claude Opus 5.5 | $4 / MTok | $5 / MTok | $8 / MTok | $0.20 / MTok<sup>2</sup> | $20 / MTok |',
  '| Claude Haiku 5.5 (for prompts up to 100,000 tokens) | $0.10 / MTok | $0.125 / MTok | $0.20 / MTok | $0.01 / MTok | $0.50 / MTok |',
  '| Claude Haiku 5.5 (for prompts over 100,000 tokens) | $0.50 / MTok | $0.625 / MTok | $1 / MTok | $0.05 / MTok | $2.50 / MTok |',
  '',
];

const SECTION_RAPIDE = [
  '### Fast mode pricing',
  '',
  'Fast mode provides up to 2.5x higher output tokens per second at premium pricing.',
  '',
  '| Model | Input | Output |',
  '| ----- | ----- | ----- |',
  '| Claude Opus 5.5 | $8 USD / MTok | $40 USD / MTok |',
  '| Claude Mythos 5.2 | $16 USD / MTok | $80 USD / MTok |',
  '',
  '### Batch processing',
  '',
  '| Model | Batch input | Batch output |',
  '| :-- | :-- | :-- |',
  '| Claude Opus 5.5 | $2 / MTok | $10 / MTok |',
];

const PAGE = [...TABLEAU_PRINCIPAL, ...SECTION_RAPIDE].join('\n');
const OPUS_5_5: ModelPrices = { input: 4e-6, output: 2e-5, cacheCreate: 5e-6, cacheRead: 2e-7 };

test('le tableau du mode rapide se lit en dollars par jeton, entrée et sortie', () => {
  // Arrange
  const page = PAGE;

  // Act
  const rapide = parseFastModePricing(page);

  // Assert
  expect(rapide.get('claude-opus-5-5')).toEqual({ input: 8e-6, output: 4e-5 });
  expect(rapide.get('claude-mythos-5-2')).toEqual({ input: 1.6e-5, output: 8e-5 });
});

test('le tableau des lots, qui suit la section du mode rapide, n’y entre pas', () => {
  // Arrange
  const page = PAGE;

  // Act
  const rapide = parseFastModePricing(page);

  // Assert
  expect([...rapide.keys()].sort()).toEqual(['claude-mythos-5-2', 'claude-opus-5-5']);
});

test('une page sans section du mode rapide n’a aucun tarif rapide', () => {
  // Arrange
  const page = TABLEAU_PRINCIPAL.join('\n');

  // Act
  const rapide = parseFastModePricing(page);

  // Assert
  expect(rapide.size).toBe(0);
});

test('une section du mode rapide sans tableau lisible est une erreur nommée', () => {
  // Arrange
  const page = [...TABLEAU_PRINCIPAL, '### Fast mode pricing', '', 'Prices coming soon.', '', '### Batch processing'].join('\n');

  // Act
  const act = () => parseFastModePricing(page);

  // Assert
  expect(act).toThrow(/mode rapide/);
});

test('la ligne des prompts longs donne le seuil et ses quatre tarifs', () => {
  // Arrange
  const page = PAGE;

  // Act
  const longs = parseLongPromptPricing(page);

  // Assert
  expect(longs).toEqual(new Map([['claude-haiku-5-5', {
    above: 100_000,
    prices: { input: 5e-7, output: 2.5e-6, cacheCreate: 6.25e-7, cacheRead: 5e-8 },
  }]]));
});

test('le cache du mode rapide garde les multiplicateurs du tarif de base', () => {
  // Arrange
  const page = PAGE;

  // Act
  const tiers = officialTiers(page, new Map([['claude-opus-5-5', OPUS_5_5]]));

  // Assert
  expect(tiers.fast.get('claude-opus-5-5')).toEqual({ input: 8e-6, output: 4e-5, cacheCreate: 1e-5, cacheRead: 4e-7 });
});

test('un tarif rapide sans tarif de base lisible n’entre pas : son cache ne se calcule pas', () => {
  // Arrange
  const page = PAGE;

  // Act
  const tiers = officialTiers(page, new Map([['claude-opus-5-5', OPUS_5_5]]));

  // Assert
  expect(tiers.fast.has('claude-mythos-5-2')).toBe(false);
});

test('les prompts longs passent tels quels dans les barèmes officiels', () => {
  // Arrange
  const page = PAGE;

  // Act
  const tiers = officialTiers(page, new Map());

  // Assert
  expect(tiers.longPrompt.get('claude-haiku-5-5')?.above).toBe(100_000);
});
