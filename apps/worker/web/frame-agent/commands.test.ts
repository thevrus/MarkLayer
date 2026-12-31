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
  { type: AGENT_COMMAND.hideScrollbars, on: true },
  { type: AGENT_COMMAND.hideScrollbars, on: 1 },
  { type: AGENT_COMMAND.anchors, jobs: [] },
  { type: AGENT_COMMAND.anchors, jobs: [{ id: 'a', docX: 1, docY: 2 }] },
  {
    type: AGENT_COMMAND.anchors,
    jobs: [
      {
        id: 'b',
        docX: 1,
        docY: 2,
        target: { selector: '#x', tag: 'div', rect: { x: 0, y: 0, width: 10, height: 10 }, offsetX: 0.5, offsetY: 0.5 },
      },
      { id: 'c', docX: 0, docY: 0, pdf: { page: 2, x: 0.5, y: 0.25 } },
    ],
  },
  {
    type: AGENT_COMMAND.anchors,
    jobs: [{ id: 'd', docX: 0, docY: 0, quote: { exact: 'words', context: { prefix: 'some', suffix: 'here' } } }],
  },
  {
    type: AGENT_COMMAND.anchors,
    jobs: [{ id: 'd', docX: 0, docY: 0, quote: { exact: 'words', context: { prefix: 'some' } } }],
  },
  {
    type: AGENT_COMMAND.anchors,
    jobs: [{ id: 'd', docX: 0, docY: 0, quote: { exact: 'words', context: { prefix: 'x'.repeat(65), suffix: '' } } }],
  },
  { type: AGENT_COMMAND.anchors, jobs: [{ id: 'a', docX: '1', docY: 2 }] },
  { type: AGENT_COMMAND.anchors, jobs: [{ id: 'a', docX: 1, docY: 2, target: { tag: 'div' } }] },
  { type: AGENT_COMMAND.anchors, jobs: 'all' },
  { type: AGENT_COMMAND.pick, req: 3, x: 10, y: 20, orBody: false },
  { type: AGENT_COMMAND.pick, req: 3, x: 10, y: 20, anchor: { x: 1, y: 2 }, orBody: true },
  { type: AGENT_COMMAND.pick, req: 3, x: 10, y: 20, anchor: { x: 1, y: 2 }, end: { x: 0, y: 9 }, orBody: true },
  { type: AGENT_COMMAND.pick, req: 3, x: 10, y: 20, end: { x: 0 }, orBody: true },
  { type: AGENT_COMMAND.pick, req: 3, x: 10, y: 20 },
  { type: AGENT_COMMAND.pick, req: '3', x: 10, y: 20, orBody: true },
  { type: AGENT_COMMAND.resolve, req: 4, job: { id: 'a', docX: 1, docY: 2 } },
  { type: AGENT_COMMAND.resolve, req: 4, job: { id: 'a' } },
  { type: AGENT_COMMAND.check, req: 5 },
  { type: AGENT_COMMAND.check },
  { type: 'ml-agent-unknown' },
  'ml-agent-reload',
  null,
])('the agent and the viewer agree on %p', (data) => {
  const parsed = agentCommandSchema.safeParse(data);
  expect(parseAgentCommand(data)).toEqual(parsed.success ? parsed.data : null);
});
