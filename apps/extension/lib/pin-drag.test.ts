import { describe, expect, test } from 'bun:test';
import { applyOpPatch, type CommentOp, type TargetElement } from '@marklayer/types/ops';
import { pinMovePatch } from './ops';

const target = (selector: string): TargetElement => ({
  selector,
  tag: 'div',
  markdown: '',
  rect: { x: 0, y: 0, width: 10, height: 10 },
  offsetX: 1,
  offsetY: 1,
});

const op: CommentOp = {
  id: 'c1',
  tool: 'comment',
  x: 5,
  y: 5,
  text: 'Move me',
  color: '#000000',
  lineWidth: 2,
  num: 1,
  ts: 1,
  target: target('#old'),
};

/** What a peer applies: the patch after the wire's JSON round trip. */
const onPeer = (patch: object) => applyOpPatch({ op, patch: JSON.parse(JSON.stringify(patch)) });

describe('the patch a dropped pin sends', () => {
  const drop = { to: { x: 50, y: 60 }, captureViewport: { width: 800, height: 600 } };

  test('reaches a peer with the new anchor, not the old one', () => {
    const patch = pinMovePatch({ op, ...drop, anchors: { target: target('#new') } });
    expect(patch && onPeer(patch)).toMatchObject({ x: 50, y: 60, target: { selector: '#new' } });
  });

  test('is withheld when the drop found no anchor, since a peer would keep the old one and snap the pin back', () => {
    expect(pinMovePatch({ op, ...drop, anchors: {} })).toBeNull();
  });
});
