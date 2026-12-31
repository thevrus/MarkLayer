import { afterAll, afterEach, expect, test } from 'bun:test';
import { GlobalRegistrator } from '@happy-dom/global-registrator';
import { type AnchorJob, anchorResultSchema } from '../../shared/frame-protocol';

GlobalRegistrator.register({ url: 'https://marklayer.test/s/room' });

const { resolveJob } = await import('./anchors');

afterAll(async () => {
  await GlobalRegistrator.unregister();
});

const job = { id: 'a', docX: 5, docY: 6, target: { selector: '#gone', tag: 'p', offsetX: 1, offsetY: 1 } };

afterEach(() => {
  document.body.innerHTML = '';
  Reflect.deleteProperty(document, 'readyState');
});

const during = (readyState: DocumentReadyState) =>
  Object.defineProperty(document, 'readyState', { value: readyState, configurable: true });

// The viewer parses this message: a field its schema does not name would be dropped without a sound.
const lost = (j: AnchorJob) => anchorResultSchema.parse(resolveJob({ job: j, doc: document })).lost ?? false;

test('an element missing from a loaded page is reported lost, at its stored point', () => {
  during('complete');
  expect(lost(job)).toBe(true);
  expect(resolveJob({ job, doc: document })).toMatchObject({ x: 5, y: 6 });
});

test('a hidden element is reported hidden rather than lost, at its stored point', () => {
  during('complete');
  document.body.innerHTML = '<p id="gone"></p>';
  Object.defineProperty(document.getElementById('gone'), 'getClientRects', { value: () => [] });
  const result = anchorResultSchema.parse(resolveJob({ job: { ...job, target: { ...job.target } }, doc: document }));
  expect(result).toMatchObject({ x: 5, y: 6, hidden: true });
  expect(result.lost).toBeUndefined();
});

test('a page still loading, a found element and an unbound mark are not lost', () => {
  during('interactive');
  expect(lost(job)).toBe(false);
  during('complete');
  expect(lost({ id: 'b', docX: 5, docY: 6 })).toBe(false);
  document.body.innerHTML = '<p id="gone"></p>';
  expect(lost({ ...job, target: { ...job.target } })).toBe(false);
});
