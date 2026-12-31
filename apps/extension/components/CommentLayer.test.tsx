import { afterEach, beforeEach, describe, expect, mock, spyOn, test } from 'bun:test';
import { render } from 'preact';
import * as compat from 'preact/compat';
import * as jsxRuntime from 'preact/jsx-runtime';
import { act } from 'preact/test-utils';
import { configureHost } from '../lib/host-config';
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
  configureHost({});
  mock.restore();
});

function button(label: string): HTMLButtonElement {
  const found = Array.from(draft().querySelectorAll('button')).find((b) => b.textContent?.includes(label));
  if (!found) throw new Error(`no ${label} button`);
  return found;
}

const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 10)));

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

function pressEscape() {
  const event = new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true });
  Object.defineProperty(event, 'getModifierState', { value: () => false });
  window.dispatchEvent(event);
}

describe('dragging out a region', () => {
  const press = (type: string, x: number, y: number, init: PointerEventInit = {}) =>
    act(() => {
      root.firstElementChild?.dispatchEvent(
        new PointerEvent(type, {
          clientX: x,
          clientY: y,
          pointerId: 1,
          isPrimary: true,
          pointerType: 'mouse',
          bubbles: true,
          ...init,
        }),
      );
    });
  const click = (x: number, y: number) =>
    act(() => {
      root.firstElementChild?.dispatchEvent(
        new MouseEvent('click', { clientX: x, clientY: y, bubbles: true, cancelable: true }),
      );
    });
  const box = () => root.querySelector<SVGElement>('[data-region]');

  beforeEach(() => {
    Object.defineProperty(document, 'elementsFromPoint', { configurable: true, value: () => [target] });
  });

  test('posts one comment pinned to the top-right corner, whichever way it was dragged', async () => {
    press('pointerdown', 260, 180);
    press('pointermove', 200, 150);
    press('pointerup', 140, 120);
    // The browser's own click after the drag must not replace the region with a bare pin.
    click(140, 120);
    expect(box()?.style.width).toBe('120px');
    const field = draft().querySelector('textarea');
    if (!field) throw new Error('no field');
    act(() => {
      field.value = 'Crowded';
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => button('Post').click());
    for (let i = 0; i < 50 && !operations.peek().length; i++) await settle();
    expect(operations.peek()).toHaveLength(1);
    expect(operations.peek()[0]).toMatchObject({ tool: 'comment', x: 260, y: 120, region: { width: 120, height: 60 } });

    // The element doubles in width: the region covers the same share of it.
    rect = new DOMRect(100, 100, 400, 100);
    act(() => {
      hostMutationTick.value++;
    });
    expect(box()?.style.width).toBe('240px');
  });

  test('a press that barely moves is still a click', () => {
    press('pointerdown', 140, 120);
    press('pointermove', 143, 122);
    press('pointerup', 143, 122);
    click(143, 122);
    expect(draft()).toBeTruthy();
    expect(box()).toBeNull();
  });

  test('Escape drops the box and opens nothing', () => {
    press('pointerdown', 140, 120);
    press('pointermove', 240, 220);
    expect(box()).not.toBeNull();
    act(() => {
      pressEscape();
    });
    press('pointerup', 240, 220);
    click(240, 220);
    expect(box()).toBeNull();
    expect(root.querySelector('[aria-label="New comment"]')).toBeNull();
  });
});

describe('the pin screenshot', () => {
  let uploads: string[];
  const realFetch = globalThis.fetch;

  beforeEach(() => {
    uploads = [];
    configureHost({ capabilities: { capture: async () => ({ width: 800, height: 500, close() {} }) } });
    // happy-dom has no 2D context: the shot's canvas draws nothing and encodes to a stub.
    const canvas = document.createElement('canvas');
    Object.defineProperty(canvas, 'getContext', { value: () => new Proxy({}, { get: () => () => {} }) });
    Object.defineProperty(canvas, 'toBlob', { value: (done: (b: Blob | null) => void) => done(new Blob(['jpeg'])) });
    const create = document.createElement.bind(document);
    spyOn(document, 'createElement').mockImplementation((tag: string, options?: ElementCreationOptions) =>
      tag === 'canvas' ? canvas : create(tag, options),
    );
    // A plain swap, not spyOn: Bun's `typeof fetch` carries a `preconnect` a stub has no reason to implement.
    const stub = async (url: URL | RequestInfo) => {
      uploads.push(String(url));
      return Response.json({ id: 'shotAbcdefghijklmnop1', url: 'https://x/f/shotAbcdefghijklmnop1' });
    };
    Object.defineProperty(globalThis, 'fetch', { value: stub, configurable: true, writable: true });
  });

  afterEach(() => {
    Object.defineProperty(globalThis, 'fetch', { value: realFetch, configurable: true, writable: true });
  });

  // The page under the pin may be private: nothing leaves the browser for a comment never posted.
  // The shot is also taken silently: no preview thumb or capturing placeholder in the composer.
  test('a cancelled draft uploads nothing and shows no screenshot', async () => {
    openDraft({ onElement: true });
    for (let i = 0; i < 5; i++) await settle();
    expect(draft().querySelector('img[alt="Attached screenshot"]')).toBeNull();
    expect(draft().textContent).not.toContain('Capturing a screenshot');
    act(() => button('Cancel').click());
    for (let i = 0; i < 5; i++) await settle();
    expect(uploads).toEqual([]);
  });

  test('Post uploads the shot once and patches it onto the comment', async () => {
    openDraft({ onElement: true });
    for (let i = 0; i < 5; i++) await settle();
    expect(uploads).toEqual([]);
    const field = draft().querySelector('textarea');
    if (!field) throw new Error('no field');
    act(() => {
      field.value = 'Fix the spacing';
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => button('Post').click());
    const attached = () => {
      const op = operations.peek().find((o) => o.tool === 'comment');
      return op?.tool === 'comment' ? op.attachments : undefined;
    };
    for (let i = 0; i < 50 && !attached(); i++) await settle();
    expect(attached()).toEqual(['shotAbcdefghijklmnop1']);
    expect(uploads.filter((u) => u.endsWith('/f'))).toHaveLength(1);
  });
});
