import { describe, expect, test } from 'bun:test';
import { AGENT_COMMAND, type AgentCommand, type AnchorResult, FRAME_MESSAGE } from '../shared/frame-protocol';
import { createFrameLink } from './frame-link';

const at = (id: string, y: number): AnchorResult => ({
  id,
  x: 10,
  y,
  dx: 0,
  dy: 0,
  scaleX: 1,
  scaleY: 1,
  strategy: 'primary',
});
const viewport = { width: 1000, height: 800, clientWidth: 985 };

function link() {
  const sent: AgentCommand[] = [];
  const l = createFrameLink({ send: (command) => sent.push(command) });
  const state = (doc: string) =>
    l.receive({ type: FRAME_MESSAGE.agentState, doc, readyState: 'interactive', hasBody: true, isDocument: false });
  const results = ({ doc, y }: { doc: string; y: number }) =>
    l.receive({ type: FRAME_MESSAGE.anchorsResolved, doc, results: [at('pin', y)], viewport });
  const picks = () => sent.flatMap((c) => (c.type === AGENT_COMMAND.pick ? [c.req] : []));
  return { l, sent, state, results, picks };
}

describe('the frame link', () => {
  test("a late answer from the page the frame has left does not move the new page's pins", () => {
    const { l, state, results } = link();
    state('a');
    results({ doc: 'a', y: 100 });
    state('b');
    results({ doc: 'a', y: 999 });
    expect(l.resolved.value.get('pin')?.y).toBe(100);
    // Nor does a late hello from it take the frame back.
    state('a');
    results({ doc: 'b', y: 200 });
    expect(l.resolved.value.get('pin')?.y).toBe(200);
  });

  test("a site-wide mark is not shown at the previous page's spot while the new page loads", () => {
    const { l, state } = link();
    state('a');
    l.receive({
      type: FRAME_MESSAGE.anchorsResolved,
      doc: 'a',
      results: [at('site:s1', 40), at('pin', 100)],
      viewport,
    });
    state('b');
    expect(l.resolved.value.has('site:s1')).toBe(false);
    expect(l.resolved.value.get('pin')?.y).toBe(100);
  });

  test("a document's pages go with it, and a late report does not bring them back", () => {
    const { l, state } = link();
    const report = (doc: string) =>
      l.receive({ type: FRAME_MESSAGE.docPages, doc, pages: [{ top: 12, width: 700, height: 900 }] });
    const draw = (doc: string) =>
      l.receive({ type: FRAME_MESSAGE.docThumb, doc, page: 1, src: 'data:image/jpeg;base64,AA' });
    state('a');
    report('a');
    draw('a');
    expect(l.pages.value?.doc).toBe('a');
    expect(l.thumbs.value.size).toBe(1);
    state('b');
    report('a');
    draw('a');
    expect(l.pages.value).toBeNull();
    expect(l.thumbs.value.size).toBe(0);
  });

  test('a new page is sent the jobs it has not heard', () => {
    const { l, sent, state } = link();
    l.setJobs([{ id: 'pin', docX: 1, docY: 2 }]);
    sent.length = 0;
    state('a');
    expect(sent).toEqual([{ type: AGENT_COMMAND.anchors, jobs: [{ id: 'pin', docX: 1, docY: 2 }] }]);
  });

  test('a pick answered after a newer one under the same key is dropped', async () => {
    const { l, state, picks } = link();
    state('a');
    const first = l.pick({ key: 'comment', x: 1, y: 1 });
    const second = l.pick({ key: 'comment', x: 2, y: 2 });
    const [r1, r2] = picks();
    const target = { selector: '#b', tag: 'div', markdown: '' };
    l.receive({ type: FRAME_MESSAGE.picked, req: r2 ?? 0, doc: 'a', target });
    l.receive({ type: FRAME_MESSAGE.picked, req: r1 ?? 0, doc: 'a', target: { ...target, selector: '#a' } });
    expect(await first).toBe(null);
    expect((await second)?.target?.selector).toBe('#b');
  });

  test('a check answers from the page it asked, not one the frame has left', async () => {
    const { l, sent, state } = link();
    expect(await l.check()).toBeNull();
    state('a');
    state('b');
    const check = l.check();
    const req = sent.flatMap((c) => (c.type === AGENT_COMMAND.check ? [c.req] : []))[0] ?? -1;
    const answer = ({ doc, total }: { doc: string; total: number }) =>
      l.receive({ type: FRAME_MESSAGE.checked, req, doc, findings: [], total, partial: false, blank: false });
    answer({ doc: 'a', total: 9 });
    answer({ doc: 'b', total: 0 });
    expect(await check).toEqual({ findings: [], total: 0, partial: false, blank: false });
  });
});
