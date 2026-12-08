import { expect, test } from 'bun:test';
import { AGENT_COMMAND } from '../../shared/frame-names';
import { agentCommandSchema } from '../../shared/frame-protocol';
import { parseAgentCommand } from './commands';

// The agent's guard drifting from the viewer's schema would drop commands without a sound.
test.each([
  { type: AGENT_COMMAND.freeze, on: true },
  { type: AGENT_COMMAND.freeze, on: 'yes' },
  { type: AGENT_COMMAND.still },
  { type: AGENT_COMMAND.scrollBy, dx: 1.5, dy: -20 },
  { type: AGENT_COMMAND.scrollBy, dx: Number.NaN, dy: 0 },
  { type: AGENT_COMMAND.scrollBy, dx: 1 },
  { type: AGENT_COMMAND.scrollTo, top: 0, smooth: false },
  { type: AGENT_COMMAND.scrollTo, top: Number.POSITIVE_INFINITY, smooth: true },
  { type: AGENT_COMMAND.scrollTo, top: '10', smooth: true },
  { type: AGENT_COMMAND.reload, extra: 1 },
  { type: 'ml-agent-unknown' },
  'ml-agent-reload',
  null,
])('the agent and the viewer agree on %p', (data) => {
  const parsed = agentCommandSchema.safeParse(data);
  expect(parseAgentCommand(data)).toEqual(parsed.success ? parsed.data : null);
});
