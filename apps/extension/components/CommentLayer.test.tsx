import { afterEach, beforeEach, expect, mock, test } from 'bun:test';
import { render } from 'preact';
import * as compat from 'preact/compat';
import * as jsxRuntime from 'preact/jsx-runtime';
import { act } from 'preact/test-utils';
import { ensureScrollTickListener, hostMutationTick } from '../lib/host-mutations';
import { operations } from '../lib/ops';
import { activeTool } from '../lib/tool-state';

const baseUi = Bun.resolveSync('@base-ui/react', import.meta.dir);
const fromBaseUi = (id: string) => Bun.resolveSync(id, baseUi);
mock.module(fromBaseUi('react'), () => compat);
mock.module(fromBaseUi('react-dom'), () => compat);
mock.module(fromBaseUi('react/jsx-runtime'), () => jsxRuntime);

const { CommentLayer } = await import('./CommentLayer');

let root: HTMLDivElement;
let target: HTMLDivElement;
let rect: DOMRect;
const originalPick = Object.getOwnPropertyDescriptor(document, 'elementsFromPoint');

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

function draft(): HTMLElement {
  const panel = root.querySelector<HTMLElement>('[aria-label="New comment"]');
  if (!panel) throw new Error('no draft open');
  return panel;
}

beforeEach(() => {
  window.scrollTo(0, 0);
  ensureScrollTickListener();
  target = document.createElement('div');
  document.body.appendChild(target);
  rect = new DOMRect(100, 100, 200, 100);
  target.getBoundingClientRect = () => rect;
  root = document.createElement('div');
  document.body.appendChild(root);
  act(() => {
    activeTool.value = 'comment';
    render(<CommentLayer />, root);
  });
});

/** Click at (140, 120), on the target element or on bare page. */
function openDraft({ onElement }: { onElement: boolean }) {
  const hits = onElement ? [target] : [];
  Object.defineProperty(document, 'elementsFromPoint', { configurable: true, value: () => hits });
  act(() => {
    root.firstElementChild?.dispatchEvent(new MouseEvent('click', { clientX: 140, clientY: 120, bubbles: true }));
  });
}

afterEach(() => {
  act(() => render(null, root));
  root.remove();
  target.remove();
  operations.value = [];
  activeTool.value = 'navigate';
  window.scrollTo(0, 0);
  if (originalPick) Object.defineProperty(document, 'elementsFromPoint', originalPick);
  else Reflect.deleteProperty(document, 'elementsFromPoint');
});

test('the open draft scrolls with the page instead of staying put on screen', async () => {
  openDraft({ onElement: false });
  const before = Number.parseFloat(draft().style.top);
  await act(async () => {
    window.scrollTo(0, 100);
    window.dispatchEvent(new Event('scroll'));
    await nextFrame();
  });
  expect(Number.parseFloat(draft().style.top)).toBe(before - 100);
});

test('the open draft follows its element when the page reflows under it', () => {
  openDraft({ onElement: true });
  const before = Number.parseFloat(draft().style.left);
  rect = new DOMRect(250, 100, 200, 100);
  act(() => {
    hostMutationTick.value++;
  });
  expect(Number.parseFloat(draft().style.left)).toBe(before + 150);
});

test('Post keeps the element geometry from the click, not from after a reflow', async () => {
  openDraft({ onElement: true });
  rect = new DOMRect(250, 200, 100, 50);
  const field = draft().querySelector('textarea');
  if (!field) throw new Error('no field');
  act(() => {
    field.value = 'Fix the spacing';
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const post = Array.from(draft().querySelectorAll('button')).find((b) => b.textContent?.includes('Post'));
  if (!post) throw new Error('no Post button');
  await act(async () => {
    post.click();
  });
  // Post awaits the picker's uploads, which can take more than one tick when the whole suite loads the machine.
  for (let i = 0; i < 50 && !operations.peek().some((o) => o.tool === 'comment'); i++) {
    await act(() => new Promise((resolve) => setTimeout(resolve, 10)));
  }
  const op = operations.peek().find((o) => o.tool === 'comment');
  if (op?.tool !== 'comment') throw new Error('comment not posted');
  expect(op.target?.rect).toEqual({ x: 100, y: 100, width: 200, height: 100 });
  expect({ x: op.target?.offsetX, y: op.target?.offsetY }).toEqual({ x: 40, y: 20 });
});
