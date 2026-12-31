import { afterAll, beforeEach, expect, test } from 'bun:test';
import { GlobalRegistrator } from '@happy-dom/global-registrator';
import type { PageFinding } from '../../shared/frame-protocol';

GlobalRegistrator.register({ url: 'https://marklayer.test/s/abc' });
const { operations } = await import('@ext/lib/ops');
const { checkState, findingText, pinFinding, pinOf } = await import('./pageCheck');

afterAll(async () => {
  await GlobalRegistrator.unregister();
});

const finding: PageFinding = {
  issue: { rule: 'contrast', ratio: 3.54, needed: 4.5, fg: '#828282', bg: '#f6f6ef', count: 3 },
  target: { selector: '#rank', tag: 'span', markdown: '' },
  x: 10,
  y: 20,
};

beforeEach(() => {
  operations.value = [];
});

test('a pinned finding is a comment on its element, and reads as pinned until that comment is closed or gone', () => {
  expect(pinOf(finding)).toBeUndefined();
  pinFinding(finding);
  const pin = pinOf(finding);
  expect(pin).toMatchObject({ tool: 'comment', status: 'open', x: 10, y: 20, target: { selector: '#rank' } });
  expect(pinOf({ ...finding, target: { ...finding.target, selector: '#other' } })).toBeUndefined();

  if (!pin) throw new Error('not pinned');
  // A fix that did not take has to be pinnable again.
  operations.value = [{ ...pin, status: 'resolved' }];
  expect(pinOf(finding)).toBeUndefined();
  operations.value = [];
  expect(pinOf(finding)).toBeUndefined();
});

test('a blank page is never reported as a clean one', () => {
  const nothing = { findings: [], total: 0, partial: false };
  expect(checkState({ ...nothing, blank: true })).toEqual({ phase: 'blank' });
  expect(checkState({ ...nothing, blank: false })).toEqual({ phase: 'done', ...nothing });
});

test('the comment says how far off it is and how widespread', () => {
  expect(findingText(finding)).toBe(
    'Low contrast: #828282 on #f6f6ef is 3.54:1, and text this size needs 4.5:1. 2 more places use the same colours.',
  );
});
