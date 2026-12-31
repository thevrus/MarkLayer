import { afterAll, describe, expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { GlobalRegistrator } from '@happy-dom/global-registrator';
import { buildFrameAgent, GENERATED_PATH } from '../../../scripts/build-frame-agent';
import { AGENT_COMMAND, type AgentCommand } from '../../../shared/frame-protocol';
import { listenForCommands, parseAgentCommand } from '../../../web/frame-agent/commands';

GlobalRegistrator.register({ url: 'https://marklayer.test/proxied' });
const { hasBody } = await import('../../../web/frame-agent/index');
const { isBlank } = await import('../../../web/frame-agent/check');

afterAll(async () => {
  await GlobalRegistrator.unregister();
});

const APP = 'https://marklayer.test';

describe('the frame agent', () => {
  test('the inlined bundle is built from the current source', async () => {
    // Run `bun scripts/build-frame-agent.ts` in apps/worker when this fails.
    expect(await readFile(GENERATED_PATH, 'utf8')).toBe(await buildFrameAgent());
  });

  test('a body with only text counts as having a body', () => {
    document.body.innerHTML = 'OK';
    expect(hasBody(document)).toBe(true);
    document.body.innerHTML = '   ';
    expect(hasBody(document)).toBe(false);
    document.body.innerHTML = '';
    expect(hasBody(document)).toBe(false);
    document.body.innerHTML = '<div></div>';
    expect(hasBody(document)).toBe(true);
  });

  test('a page showing no text or media is blank, whatever scripts it holds', () => {
    // No layout here, so every box is given a size; what is left to decide is what counts as content.
    const real = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 100, 20);
    try {
      const blank = (html: string) => {
        document.body.innerHTML = html;
        return isBlank(document);
      };
      expect(blank('<script style="display:none">boot()</script><div></div>')).toBe(true);
      expect(blank('<p style="display:none">Loading</p>')).toBe(true);
      expect(blank('<p>Hello</p>')).toBe(false);
      expect(blank('<canvas></canvas>')).toBe(false);
    } finally {
      Element.prototype.getBoundingClientRect = real;
    }
  });

  test('obeys only its parent at the app origin', () => {
    const parent = { name: 'the viewer' };
    const win = Object.assign(new EventTarget(), { parent });
    const obeyed: AgentCommand[] = [];
    listenForCommands({ win, appOrigin: APP, parse: parseAgentCommand, run: (command) => obeyed.push(command) });
    const send = ({ source, origin }: { source: object; origin: string }) => {
      const event = new MessageEvent('message', { data: { type: AGENT_COMMAND.still }, origin });
      Object.defineProperty(event, 'source', { value: source });
      win.dispatchEvent(event);
    };
    send({ source: { name: 'a popup the page opened' }, origin: APP });
    send({ source: parent, origin: 'https://evil.example' });
    expect(obeyed).toEqual([]);
    send({ source: parent, origin: APP });
    expect(obeyed).toEqual([{ type: AGENT_COMMAND.still }]);
  });
});
