// Le hook n'envoie aucune décision à l'agent : Claude Code n'a pas à l'attendre. L'installation
// le déclare en arrière-plan chez Claude Code seulement, et remet à jour une entrée qui ne l'est pas.

import { afterEach, expect, test } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { install, _internals } from '../../src/server/install-hooks.ts';
import pkg from '../../package.json' with { type: 'json' };

type HookLine = { type: string; command: string; timeout?: number; async?: boolean };
type HooksFile = { hooks: Record<string, Array<{ hooks: HookLine[] }>> };

const COMMANDE_CLAUDE = `npx --yes @vcueto/agent-viz@${pkg.version} hook --source=claude`;

const dirsCreated: string[] = [];

afterEach(() => {
  for (const d of dirsCreated.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

function dossier(prefix: string): string {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  dirsCreated.push(d);
  return d;
}

function projet(): string {
  const root = dossier('avtest-async-');
  fs.mkdirSync(path.join(root, '.git'));
  return root;
}

function lignes(file: string): HookLine[] {
  const contenu: HooksFile = JSON.parse(fs.readFileSync(file, 'utf8'));
  return Object.values(contenu.hooks).flatMap(entrees => entrees.flatMap(e => e.hooks));
}

function claudeSansAsync(): HooksFile {
  return {
    hooks: Object.fromEntries(_internals.eventsFor('claude')
      .map(ev => [ev, [{ hooks: [{ type: 'command', command: COMMANDE_CLAUDE, timeout: 10 }] }]])),
  };
}

test('une installation pour Claude Code écrit chaque hook en arrière-plan', () => {
  // Arrange
  const root = projet();

  // Act
  install({ target: 'claude', scope: 'project', cwd: root, packageRoot: dossier('avtest-pkg-') });

  // Assert
  const ecrites = lignes(path.join(root, '.claude', 'settings.json'));
  expect(ecrites.map(h => h.async)).toEqual(_internals.eventsFor('claude').map(() => true));
});

test('une installation pour Codex n écrit pas de champ async', () => {
  // Arrange
  const root = projet();

  // Act
  install({ target: 'codex', scope: 'project', cwd: root, packageRoot: dossier('avtest-pkg-') });

  // Assert
  const ecrites = lignes(path.join(root, '.codex', 'hooks.json'));
  expect(ecrites.filter(h => 'async' in h)).toEqual([]);
});

test('une entrée Claude Code sans async est signalée périmée', () => {
  // Arrange
  const settings = claudeSansAsync();

  // Act
  const audit = _internals.auditSettings(settings, COMMANDE_CLAUDE);

  // Assert
  expect(audit.filter(a => !a.stale).map(a => a.event)).toEqual([]);
});

test('une installation réécrit en arrière-plan une entrée Claude Code qui ne l est pas', () => {
  // Arrange
  const root = projet();
  const file = path.join(root, '.claude', 'settings.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(claudeSansAsync()));

  // Act
  install({ target: 'claude', scope: 'project', cwd: root, packageRoot: dossier('avtest-pkg-') });

  // Assert
  expect(lignes(file).map(h => h.async)).toEqual(_internals.eventsFor('claude').map(() => true));
});

test('une entrée Claude Code déjà en arrière-plan n est pas réécrite', () => {
  // Arrange
  const root = projet();
  const file = path.join(root, '.claude', 'settings.json');
  const avant = claudeSansAsync();
  for (const entrees of Object.values(avant.hooks)) entrees[0]!.hooks[0]!.async = true;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(avant));

  // Act
  const result = install({ target: 'claude', scope: 'project', cwd: root, packageRoot: dossier('avtest-pkg-') });

  // Assert
  expect((result.claude as { action?: string }).action).toBe('noop');
});
