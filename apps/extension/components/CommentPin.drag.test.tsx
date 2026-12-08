import { afterAll, afterEach, describe, expect, mock, test } from 'bun:test';
import type { CommentOp } from '@marklayer/types/ops';
import { render } from 'preact';
import * as compat from 'preact/compat';
import * as jsxRuntime from 'preact/jsx-runtime';
import { localUser } from '../lib/identity';
import { operations } from '../lib/ops';
import { canEditFromRoom } from '../lib/session-rights';

const baseUi = Bun.resolveSync('@base-ui/react', import.meta.dir);
const fromBaseUi = (id: string) => Bun.resolveSync(id, baseUi);
mock.module(fromBaseUi('react'), () => compat);
mock.module(fromBaseUi('react-dom'), () => compat);
mock.module(fromBaseUi('react/jsx-runtime'), () => jsxRuntime);

const { CommentPin } = await import('./CommentPin');

// happy-dom has no hit-testing; an empty stack is a drop on bare page, which binds to the body.
const realElementsFromPoint = Object.getOwnPropertyDescriptor(document, 'elementsFromPoint');
Object.defineProperty(document, 'elementsFromPoint', { value: () => [], configurable: true, writable: true });
afterAll(() => {
  if (realElementsFromPoint) Object.defineProperty(document, 'elementsFromPoint', realElementsFromPoint);
  else Reflect.deleteProperty(document, 'elementsFromPoint');
});

/** happy-dom's KeyboardEvent lacks `getModifierState`, which tinykeys calls. */
function pressEscape() {
  const event = new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true });
  Object.defineProperty(event, 'getModifierState', { value: () => false });
  window.dispatchEvent(event);
}

const pin = (over: Partial<CommentOp> = {}): CommentOp => ({
  id: 'c1',
  tool: 'comment',
  x: 100,
  y: 100,
  text: 'Move me',
  color: '#000000',
  lineWidth: 2,
  num: 1,
  ts: 1_700_000_000_000,
  authorId: localUser.id,
  ...over,
});

const pointer = (type: string, at: { x: number; y: number }) =>
  new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: at.x,
    clientY: at.y,
    pointerId: 1,
    isPrimary: true,
    button: 0,
    pointerType: 'mouse',
  });

/** Press the pin at (100, 100), walk the pointer along `path`, run `release`, and report what the room and the click saw. */
function gesture({ op, path, release }: { op: CommentOp; path: { x: number; y: number }[]; release: () => void }) {
  operations.value = [op];
  const root = document.createElement('div');
  document.body.appendChild(root);
  render(<CommentPin op={op} />, root);
  const marker = root.querySelector('[data-marker]');
  const dot = marker?.querySelector('.rounded-full');
  let clicked = 0;
  root.addEventListener('click', () => clicked++);
  dot?.dispatchEvent(pointer('pointerdown', { x: 100, y: 100 }));
  for (const at of path) window.dispatchEvent(pointer('pointermove', at));
  release();
  dot?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  const after = operations.value.find((o) => o.id === op.id);
  render(null, root);
  root.remove();
  return { after, clicked };
}

const up = (at: { x: number; y: number }) => () => window.dispatchEvent(pointer('pointerup', at));

describe('dragging a comment pin', () => {
  afterEach(() => {
    operations.value = [];
    canEditFromRoom.value = undefined;
  });

  test('a press that wanders under the threshold is a click, not a move', () => {
    const { after, clicked } = gesture({ op: pin(), path: [{ x: 102, y: 101 }], release: up({ x: 102, y: 101 }) });
    expect(after).toMatchObject({ x: 100, y: 100 });
    expect(clicked).toBe(1);
  });

  test('a drag moves the pin by the pointer travel, re-anchors it, and eats the click that ends it', () => {
    const { after, clicked } = gesture({
      op: pin(),
      path: [
        { x: 110, y: 100 },
        { x: 140, y: 160 },
      ],
      release: up({ x: 140, y: 160 }),
    });
    expect(after).toMatchObject({
      x: 140,
      y: 160,
      target: { offsetX: expect.any(Number), offsetY: expect.any(Number) },
    });
    expect(clicked).toBe(0);
  });

  test('Escape mid-drag puts the pin back', () => {
    const { after } = gesture({
      op: pin(),
      path: [{ x: 140, y: 160 }],
      release: () => {
        pressEscape();
        up({ x: 140, y: 160 })();
      },
    });
    expect(after).toMatchObject({ x: 100, y: 100 });
  });

  test("someone else's pin does not move", () => {
    const { after } = gesture({
      op: pin({ authorId: 'someone-else' }),
      path: [{ x: 140, y: 160 }],
      release: up({ x: 140, y: 160 }),
    });
    expect(after).toMatchObject({ x: 100, y: 100 });
  });

  test('a view-only session cannot move even its own pin', () => {
    canEditFromRoom.value = false;
    const { after } = gesture({ op: pin(), path: [{ x: 140, y: 160 }], release: up({ x: 140, y: 160 }) });
    expect(after).toMatchObject({ x: 100, y: 100 });
  });
});
