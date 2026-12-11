import { afterAll, afterEach, beforeEach, expect, spyOn, test } from 'bun:test';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { stubResizeObserver } from '../test/resize-observer';
import { Canvas } from './Canvas';

const root = document.createElement('div');
const observers = stubResizeObserver();
const box = spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect');
const realDpr = window.devicePixelRatio;

const setBox = (width: number, height: number) => box.mockReturnValue(new DOMRect(0, 0, width, height));
const buffer = () => {
  const canvas = root.querySelector('canvas');
  return [canvas?.width, canvas?.height];
};

beforeEach(() => {
  Object.defineProperty(window, 'devicePixelRatio', { value: 2, configurable: true });
  // Short of the window by a classic scrollbar each way, which `innerWidth` and `innerHeight` count.
  setBox(innerWidth - 17, innerHeight - 17);
  document.body.appendChild(root);
  act(() => render(<Canvas />, root));
});

afterEach(() => {
  act(() => render(null, root));
  root.remove();
});

afterAll(() => {
  box.mockRestore();
  observers.restore();
  Object.defineProperty(window, 'devicePixelRatio', { value: realDpr, configurable: true });
});

test('the buffer is the canvas box in device pixels, not the window', () => {
  expect(buffer()).toEqual([(innerWidth - 17) * 2, (innerHeight - 17) * 2]);
});

test('a scrollbar going away resizes the buffer with no window resize', () => {
  setBox(800, 600);
  observers.resized('canvas');
  expect(buffer()).toEqual([1600, 1200]);
});

test('a page hiding the overlay leaves the buffer alone', () => {
  const before = buffer();
  setBox(0, 0);
  observers.resized('canvas');
  expect(buffer()).toEqual(before);
});
