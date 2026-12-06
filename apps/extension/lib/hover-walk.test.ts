import { expect, test } from 'bun:test';
import { altWheelWalker, stepHover } from './hover-walk';

// happy-dom lays nothing out, so each element's box is stubbed.
function box(el: Element, w: number) {
  el.getBoundingClientRect = () => new DOMRect(0, 0, w, 10);
}

function build() {
  document.body.innerHTML =
    '<table id="table"><tbody id="tbody"><tr id="row"><td id="cell"><span id="leaf"></span></td></tr></tbody></table>';
  const get = (id: string) => {
    const el = document.getElementById(id);
    if (!el) throw new Error(id);
    return el;
  };
  const els = { table: get('table'), tbody: get('tbody'), row: get('row'), cell: get('cell'), leaf: get('leaf') };
  box(els.table, 400);
  box(els.tbody, 300);
  box(els.row, 300);
  box(els.cell, 100);
  box(els.leaf, 40);
  return els;
}

test('widening skips same-box ancestors and narrowing retraces exactly what was climbed', () => {
  const { table, row, cell, leaf } = build();
  const toCell = stepHover({ el: leaf, stack: [], dir: 'up' });
  expect(toCell?.el).toBe(cell);
  const toRow = stepHover({ el: cell, stack: toCell?.stack ?? [], dir: 'up' });
  expect(toRow?.el).toBe(row);
  const toTable = stepHover({ el: row, stack: toRow?.stack ?? [], dir: 'up' });
  expect(toTable?.el).toBe(table);
  const back = stepHover({ el: table, stack: toTable?.stack ?? [], dir: 'down' });
  expect(back?.el).toBe(row);
  expect(stepHover({ el: row, stack: back?.stack ?? [], dir: 'down' })?.el).toBe(cell);
});

test('widening stops below body and the document element', () => {
  const { table } = build();
  expect(stepHover({ el: table, stack: [], dir: 'up' })).toBeNull();
  expect(stepHover({ el: document.documentElement, stack: [], dir: 'up' })).toBeNull();
});

test('stepping down with an empty stack falls back to the first child', () => {
  const { cell, leaf } = build();
  expect(stepHover({ el: cell, stack: [], dir: 'down' })?.el).toBe(leaf);
  expect(stepHover({ el: leaf, stack: [], dir: 'down' })).toBeNull();
});

function wheel({
  altKey = true,
  deltaY = -1,
  timeStamp = 0,
}: {
  altKey?: boolean;
  deltaY?: number;
  timeStamp?: number;
}) {
  const calls = { prevented: 0 };
  const e = { altKey, deltaY, timeStamp, preventDefault: () => calls.prevented++, stopPropagation: () => {} };
  return { e, calls };
}

test('Alt+wheel claims the wheel only while active and steps once per burst', () => {
  const steps: string[] = [];
  let on = true;
  const walk = altWheelWalker({ active: () => on, step: (d) => steps.push(d) });

  const plain = wheel({ altKey: false });
  walk(plain.e);
  on = false;
  const idle = wheel({});
  walk(idle.e);
  on = true;
  expect([plain.calls.prevented, idle.calls.prevented, steps.length]).toEqual([0, 0, 0]);

  walk(wheel({ timeStamp: 1000 }).e);
  expect(steps).toEqual(['up']);
  // A flick and its momentum tail: every event lands within the gap of the one before.
  for (let t = 1016; t <= 1400; t += 16) walk(wheel({ timeStamp: t }).e);
  expect(steps).toEqual(['up']);
  walk(wheel({ deltaY: 1, timeStamp: 1600 }).e);
  expect(steps).toEqual(['up', 'down']);
});
