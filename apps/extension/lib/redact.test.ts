import { describe, expect, test } from 'bun:test';
import type { TargetElement } from '@marklayer/types/ops';
import { redactTarget } from '@marklayer/types/ops';
import { operations } from './ops';
import { redactRectsForCrop, shootRedacted, viewportRedactions } from './redact';

describe('redactRectsForCrop', () => {
  // A miss here uploads what the redaction was drawn to hide, and nothing on screen shows it.
  test('maps a box inside the crop to device px at DPR 2', () => {
    const crop = { x: 100, y: 200, width: 400, height: 300 };
    const rects = redactRectsForCrop({ boxes: [{ x: 150, y: 250, width: 50, height: 20 }], crop, perCssPx: 2 });
    expect(rects).toEqual([{ x: 100, y: 100, width: 100, height: 40 }]);
  });

  test('clips a box hanging off the crop to the part inside it', () => {
    const crop = { x: 0, y: 0, width: 100, height: 100 };
    const rects = redactRectsForCrop({ boxes: [{ x: -20, y: 80, width: 50, height: 50 }], crop, perCssPx: 2 });
    expect(rects).toEqual([{ x: 0, y: 160, width: 60, height: 40 }]);
  });

  test('skips a box wholly outside the crop', () => {
    const crop = { x: 0, y: 0, width: 100, height: 100 };
    expect(redactRectsForCrop({ boxes: [{ x: 100, y: 0, width: 10, height: 10 }], crop, perCssPx: 1 })).toEqual([]);
  });

  test('rounds outward at a fractional ratio, never leaving an edge pixel uncovered', () => {
    const crop = { x: 0, y: 0, width: 1000, height: 1000 };
    const rects = redactRectsForCrop({ boxes: [{ x: 10.4, y: 10.4, width: 10, height: 10 }], crop, perCssPx: 1.5 });
    expect(rects).toEqual([{ x: 15, y: 15, width: 16, height: 16 }]);
  });
});

describe('redactTarget', () => {
  // Ops are readable by anyone with the link: the anchor must not carry the hidden content along.
  test('keeps the selector and offsets, drops every copy of the element content', () => {
    const full: TargetElement = {
      selector: '#card',
      tag: 'div',
      markdown: '## div\n\nAcme Ltd, card 4242 4242 4242 4242',
      text: 'card 4242 4242 4242 4242',
      visibleText: 'card 4242 4242 4242 4242',
      attributes: { 'data-email': 'jane@example.com' },
      styles: { color: 'red' },
      classes: ['secret'],
      id: 'card',
      rect: { x: 1, y: 2, width: 3, height: 4 },
      offsetX: 5,
      offsetY: 6,
    };
    const kept = redactTarget(full);
    expect(JSON.stringify(kept)).not.toContain('4242');
    expect(JSON.stringify(kept)).not.toContain('jane@');
    expect(kept).toMatchObject({ selector: '#card', offsetX: 5, offsetY: 6, rect: full.rect });
  });
});

describe('shootRedacted', () => {
  // Fail closed: a shot whose redactions cannot be placed must reject, never come back bare.
  test('rejects when the boxes cannot be read after the capture', async () => {
    let calls = 0;
    const redactions = () => {
      calls += 1;
      if (calls > 1) throw new Error('anchor resolve failed');
      return [];
    };
    await expect(shootRedacted({ shoot: async () => 'pixels', redactions })).rejects.toThrow('anchor resolve failed');
  });

  test('covers the box where it was before and after the capture, for a scroll in between', async () => {
    let y = 0;
    const redactions = () => [{ x: 0, y: y++ * 100, width: 10, height: 10 }];
    const { boxes } = await shootRedacted({ shoot: async () => 'pixels', redactions });
    expect(boxes.map((b) => b.y)).toEqual([0, 100]);
  });
});

describe('viewportRedactions', () => {
  // Unanchored, a phone-drawn box sits at the phone layout's coordinates: painting it there would miss.
  test('refuses an unanchored redaction drawn on a phone', () => {
    operations.value = [
      {
        id: 'r1',
        tool: 'redact',
        color: '#111111',
        lineWidth: 0,
        startX: 0,
        startY: 0,
        endX: 10,
        endY: 10,
        ts: 1,
        device: 'mobile',
      },
    ];
    expect(() => viewportRedactions()).toThrow();
    operations.value = [];
  });
});
