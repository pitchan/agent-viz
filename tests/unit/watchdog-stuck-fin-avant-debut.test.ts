// Hooks lancés en arrière-plan : la fin d'un outil peut arriver avant son début.
// Un outil déjà terminé ne figure jamais dans une alerte « outil bloqué ».

import { expect, test } from 'vitest';
import { createWatchdog } from '../../src/engine/watchdog/detector.ts';

const T = 1_700_000_000_000;
const iso = (ms: number) => new Date(ms).toISOString();

function toolEvent(name: string, at: number, id: string, command: string) {
  return {
    session_id: 'sid1', hook_event_name: name, tool_name: 'Bash',
    tool_input: { command }, tool_use_id: id, _ts: iso(at),
  };
}

test('un outil dont la fin arrive avant le début ne figure pas dans l alerte outil bloqué', () => {
  // Arrange
  const wd = createWatchdog({ now: () => T });
  wd.processEvent(toolEvent('PostToolUse', T - 5 * 60_000, 'tA', 'ls'));
  wd.processEvent(toolEvent('PreToolUse', T - 5 * 60_000 + 10, 'tA', 'ls'));
  wd.processEvent(toolEvent('PreToolUse', T - 4 * 60_000, 'tB', 'npm run build'));

  // Act
  const alert = wd.tick().newAlerts[0];

  // Assert
  expect(alert!.tools.map(t => t.toolUseId)).toEqual(['tB']);
});
