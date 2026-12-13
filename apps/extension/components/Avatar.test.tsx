import { afterEach, expect, test } from 'bun:test';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { Avatar } from './Avatar';

const host = document.createElement('div');
document.body.appendChild(host);

afterEach(() => {
  act(() => render(null, host));
});

const stamp = () => host.querySelector('[data-wf-pack="stamps"]');

test('a person is a stamp filled with their colour', () => {
  act(() => render(<Avatar name="Ada Lovelace" color="#f43f5e" />, host));
  const face = stamp();
  expect(face?.getAttribute('data-wf-pack')).toBe('stamps');
  expect(face?.innerHTML.toLowerCase()).toContain('#f43f5e');
});

test('the same name keeps the same face', () => {
  act(() => render(<Avatar name="Ada Lovelace" color="#f43f5e" />, host));
  const id = stamp()?.getAttribute('data-wf-id');
  act(() => render(<Avatar name="Ada Lovelace" color="#10b981" />, host));
  expect(stamp()?.getAttribute('data-wf-id')).toBe(id);
  expect(id).toBeTruthy();
});

test('two copies of one person do not share a clip path', () => {
  act(() =>
    render(
      <div>
        <Avatar name="Ada Lovelace" color="#f43f5e" />
        <Avatar name="Ada Lovelace" color="#f43f5e" />
      </div>,
      host,
    ),
  );
  const ids = [...host.querySelectorAll('clipPath')].map((el) => el.id);
  expect(ids.length).toBeGreaterThan(1);
  expect(new Set(ids).size).toBe(ids.length);
});

test('an idle person holds still', () => {
  act(() => render(<Avatar name="Ada Lovelace" color="#f43f5e" dim />, host));
  expect(stamp()?.getAttribute('data-wf-motion')).toBe('off');
});

test('an agent keeps its mark', () => {
  act(() => render(<Avatar name="Claude" color="#D97757" agent="claude" />, host));
  expect(stamp()).toBeNull();
  expect(host.querySelector('svg')).not.toBeNull();
});
