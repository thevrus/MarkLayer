import { afterEach, expect, mock, test } from 'bun:test';
import type { CommentOp } from '@marklayer/types/ops';
import { render } from 'preact';
import * as compat from 'preact/compat';
import * as jsxRuntime from 'preact/jsx-runtime';
import { act } from 'preact/test-utils';
import { heldOps } from '../lib/batch';

const baseUi = Bun.resolveSync('@base-ui/react', import.meta.dir);
const fromBaseUi = (id: string) => Bun.resolveSync(id, baseUi);
mock.module(fromBaseUi('react'), () => compat);
mock.module(fromBaseUi('react-dom'), () => compat);
mock.module(fromBaseUi('react/jsx-runtime'), () => jsxRuntime);

const { HeldPins } = await import('./BatchSend');

const root = document.createElement('div');
document.body.appendChild(root);

afterEach(() => {
  act(() => render(null, root));
  heldOps.value = [];
});

const held = (over: Partial<CommentOp>): CommentOp => ({
  id: 'c1',
  tool: 'comment',
  num: 1,
  text: 'Crowded',
  x: 260,
  y: 120,
  color: '#000000',
  lineWidth: 2,
  ts: 1,
  ...over,
});

test('a held comment keeps the box it was dragged out with, and a clicked one has none', () => {
  heldOps.value = [held({ region: { width: 120, height: 60 } }), held({ id: 'c2' })];
  act(() => render(<HeldPins />, root));
  const boxes = root.querySelectorAll<SVGElement>('[data-region]');
  expect(boxes).toHaveLength(1);
  expect(boxes[0]?.style.left).toBe('140px');
  expect(boxes[0]?.style.top).toBe('120px');
  expect(boxes[0]?.style.width).toBe('120px');
  expect(root.querySelectorAll('[data-marker]')).toHaveLength(2);
});
