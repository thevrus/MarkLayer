import { describe, expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { buildFrameAgent, GENERATED_PATH } from '../../../scripts/build-frame-agent';
import { AGENT_COMMAND, type AgentCommand } from '../../../shared/frame-protocol';
import { listenForCommands } from '../../../web/frame-agent/commands';

const APP = 'https://marklayer.test';

describe('the frame agent', () => {
  test('the inlined bundle is built from the current source', async () => {
    // Run `bun scripts/build-frame-agent.ts` in apps/worker when this fails.
    expect(await readFile(GENERATED_PATH, 'utf8')).toBe(await buildFrameAgent());
  });

  test('obeys only its parent at the app origin', () => {
    const parent = { name: 'the viewer' };
    const win = Object.assign(new EventTarget(), { parent });
    const obeyed: AgentCommand[] = [];
    listenForCommands({ win, appOrigin: APP, run: (command) => obeyed.push(command) });
    const send = ({ source, origin }: { source: object; origin: string }) => {
      const event = new MessageEvent('message', { data: { type: AGENT_COMMAND.reload }, origin });
      Object.defineProperty(event, 'source', { value: source });
      win.dispatchEvent(event);
    };
    send({ source: { name: 'a popup the page opened' }, origin: APP });
    send({ source: parent, origin: 'https://evil.example' });
    expect(obeyed).toEqual([]);
    send({ source: parent, origin: APP });
    expect(obeyed).toEqual([{ type: AGENT_COMMAND.reload }]);
  });
});
