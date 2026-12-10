// Hooks lancés en arrière-plan : la fin d'un outil peut être écrite avant son début.
// Le graphe montre alors l'outil terminé, jamais « en cours » pour toujours.

import { beforeEach, expect, test } from 'vitest';
import { processEvent, type HookEvent } from '../../src/web/viz-graph.ts';
import { state, vis } from '../../src/web/viz-state.ts';
import { ev, resetGraph } from '../helpers/viz-graph-events.ts';

beforeEach(resetGraph);

function read(ts: string, name: string): HookEvent {
  return ev(ts, name, { tool_name: 'Read', tool_use_id: 'toolu-1', tool_input: { file_path: 'a.ts' } });
}

test('un outil dont la fin arrive avant le début s affiche terminé', () => {
  // Arrange
  const events = [
    ev('2026-01-01T10:00:00.000Z', 'SessionStart'),
    read('2026-01-01T10:00:01.000Z', 'PostToolUse'),
    read('2026-01-01T10:00:01.010Z', 'PreToolUse'),
  ];

  // Act
  for (const e of events) processEvent(e);

  // Assert
  expect(state.nodes.get('t:toolu-1')?.status).toBe('done');
  expect(vis.runningNodes.has('t:toolu-1')).toBe(false);
});

test('un outil dont l échec arrive avant le début s affiche en échec', () => {
  // Arrange
  const events = [
    ev('2026-01-01T10:00:00.000Z', 'SessionStart'),
    read('2026-01-01T10:00:01.000Z', 'PostToolUseFailure'),
    read('2026-01-01T10:00:01.010Z', 'PreToolUse'),
  ];

  // Act
  for (const e of events) processEvent(e);

  // Assert
  expect(state.nodes.get('t:toolu-1')?.status).toBe('error');
  expect(vis.runningNodes.has('t:toolu-1')).toBe(false);
});

test('un outil dont la fin arrive avant le début n a pas de durée', () => {
  // Arrange
  const events = [
    ev('2026-01-01T10:00:00.000Z', 'SessionStart'),
    read('2026-01-01T10:00:01.000Z', 'PostToolUse'),
    read('2026-01-01T10:00:01.010Z', 'PreToolUse'),
  ];

  // Act
  for (const e of events) processEvent(e);

  // Assert
  expect(state.nodes.get('t:toolu-1')?.duration).toBeNull();
});

test('un outil dont la fin arrive avant le début garde le libellé de son début', () => {
  // Arrange
  const events = [
    ev('2026-01-01T10:00:00.000Z', 'SessionStart'),
    read('2026-01-01T10:00:01.000Z', 'PostToolUse'),
    read('2026-01-01T10:00:01.010Z', 'PreToolUse'),
  ];

  // Act
  for (const e of events) processEvent(e);

  // Assert
  expect(state.nodes.get('t:toolu-1')?.label).toBe('Read');
});
