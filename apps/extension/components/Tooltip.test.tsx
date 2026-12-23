import { afterEach, expect, mock, test } from 'bun:test';
import { render } from 'preact';
import * as compat from 'preact/compat';
import * as jsxRuntime from 'preact/jsx-runtime';
import { act } from 'preact/test-utils';

// Vite aliases React to preact/compat for the bundles; bun test has no such alias, and Base UI imports React.
const baseUi = Bun.resolveSync('@base-ui/react', import.meta.dir);
const fromBaseUi = (id: string) => Bun.resolveSync(id, baseUi);
mock.module(fromBaseUi('react'), () => compat);
mock.module(fromBaseUi('react-dom'), () => compat);
mock.module(fromBaseUi('react/jsx-runtime'), () => jsxRuntime);
const { HINT_DWELL_MS, Tooltip } = await import('./Tooltip');

const host = document.createElement('div');
document.body.appendChild(host);

afterEach(() => {
  act(() => render(null, host));
});

const hintText = 'Black out a region in every screenshot';
const enter = (el: Element) => el.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
const leave = (el: Element) => el.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }));
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function mount() {
  act(() =>
    render(
      <button type="button" aria-label="Redact">
        <Tooltip text="Redact" shortcut="B" hint={hintText} />
      </button>,
      host,
    ),
  );
  const button = host.querySelector('button');
  if (!button) throw new Error('no button mounted');
  return button;
}

test('the hint joins the label only after a dwell, and leaves with the pointer', async () => {
  const button = mount();
  await act(async () => {
    enter(button);
    await sleep(50);
  });
  expect(document.body.textContent).not.toContain(hintText);

  await act(async () => {
    await sleep(HINT_DWELL_MS + 100);
  });
  expect(document.body.textContent).toContain('Redact');
  expect(document.body.textContent).toContain(hintText);
  expect(button.getAttribute('aria-describedby')).toBeTruthy();
  expect(document.getElementById(button.getAttribute('aria-describedby') ?? '')?.textContent).toContain(hintText);

  await act(async () => {
    leave(button);
    await sleep(50);
  });
  expect(document.body.textContent).not.toContain(hintText);
});

test('keyboard focus shows the label without the hint, and focusout closes it', async () => {
  const button = mount();
  // Programmatic focus never matches `:focus-visible` here, and the tooltip only asks about that one selector.
  Object.defineProperty(button, 'matches', { value: (selector: string) => selector === ':focus-visible' });
  await act(async () => {
    button.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    await sleep(HINT_DWELL_MS + 100);
  });
  expect(document.body.textContent).toContain('Redact');
  expect(document.body.textContent).not.toContain(hintText);

  await act(async () => {
    button.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    await sleep(50);
  });
  expect(document.body.textContent).not.toContain('Redact');
});
