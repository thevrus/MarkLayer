import { describe, expect, test } from 'bun:test';
import type { CommentOp, InspectOp } from '@marklayer/types/ops';
import { buildAnnotationsPrompt, openAnnotationCount } from './prompt';

const comment = (over: Partial<CommentOp>): CommentOp => ({
  id: 'c1',
  tool: 'comment',
  num: 1,
  text: 'label is vague',
  x: 0,
  y: 0,
  color: '#000',
  lineWidth: 2,
  ts: 1,
  ...over,
});

describe('buildAnnotationsPrompt', () => {
  // A redaction is not something to act on, and must never reach an agent as if it were.
  test('leaves redactions out entirely', () => {
    const redact = {
      id: 'r1',
      tool: 'redact' as const,
      color: '#111111',
      lineWidth: 0,
      startX: 0,
      startY: 0,
      endX: 10,
      endY: 10,
      ts: 1,
    };
    expect(buildAnnotationsPrompt({ ops: [redact] })).toBeNull();
    expect(openAnnotationCount([redact, comment({ id: 'a' })])).toBe(1);
  });

  test('drops settled threads and folds replies under their root', () => {
    const out = buildAnnotationsPrompt({
      url: 'https://x.test',
      ops: [
        comment({ id: 'a', text: 'fix me', priority: 'high' }),
        comment({ id: 'b', text: 'done already', status: 'resolved' }),
        comment({ id: 'c', text: 'legacy', resolved: true }),
        comment({ id: 'r', parentId: 'a', text: 'agreed', author: 'Sam' }),
      ],
    });
    expect(out).toContain('1. fix me');
    expect(out).toContain('Priority: high');
    expect(out).toContain('Reply (Sam): agreed');
    expect(out).not.toContain('done already');
    expect(out).not.toContain('legacy');
  });

  test('says when in a video a note was left, the first second included', () => {
    const out = buildAnnotationsPrompt({ ops: [comment({ videoTime: 0 }), comment({ id: 'b', videoTime: 74.6 })] });
    expect(out).toContain('At: 0:00 in the video');
    expect(out).toContain('At: 1:14 in the video');
  });

  test('keeps a recording-only thread, labelled by what was recorded', () => {
    const out = buildAnnotationsPrompt({
      ops: [comment({ id: 'v', text: '', video: 'abc123def456ghi789jkl' })],
    });
    expect(out).toContain('1. (video note)');
  });

  test('an inspect with only CSS edits is still work, and carries each edit as an arrow line', () => {
    const inspect: InspectOp = {
      id: 'i',
      tool: 'inspect',
      color: '#000',
      lineWidth: 2,
      ts: 1,
      selector: '.card',
      tag: 'div',
      markdown: '<div/>',
      rect: { x: 0, y: 0, width: 1, height: 1 },
      styleEdits: [
        { property: 'color', from: '#111', to: '#222' },
        { property: 'gap', from: '', to: '8px' },
      ],
    };
    const out = buildAnnotationsPrompt({ ops: [inspect] });
    expect(out).toContain('1. (CSS edits)');
    expect(out).toContain('`color: #111 -> #222`');
    expect(out).toContain('`gap: (unset) -> 8px`');
  });

  test('null when nothing is open', () => {
    expect(buildAnnotationsPrompt({ ops: [comment({ status: 'dismissed' })] })).toBeNull();
  });

  // An untranscribed recording or a screenshot the agent cannot see is lost
  // work: the prompt must carry a fetchable link for each, or say nothing.
  test('links attachments, voice and video when the room origin is given', () => {
    const apiBase = 'https://marklayer.example';
    const image = 'a'.repeat(21);
    const voice = 'b'.repeat(21);
    const video = 'c'.repeat(21);
    const out = buildAnnotationsPrompt({
      apiBase,
      ops: [comment({ id: 'm', text: 'see the note', attachments: [image], voice, video })],
    });
    expect(out).toContain(`   - Image: ${apiBase}/f/${image}`);
    expect(out).toContain(`   - Voice note: ${apiBase}/f/${voice}`);
    expect(out).toContain(`   - Video note: ${apiBase}/f/${video}`);
  });

  test('omits media links when no room origin is given', () => {
    const out = buildAnnotationsPrompt({
      ops: [comment({ id: 'm', text: '', voice: 'b'.repeat(21), attachments: ['a'.repeat(21)] })],
    });
    expect(out).toContain('1. (voice note)');
    expect(out).not.toContain('/f/');
  });

  test('links a reply’s media nested under the reply, not as a bare reply', () => {
    const apiBase = 'https://marklayer.example';
    const voice = 'd'.repeat(21);
    const out = buildAnnotationsPrompt({
      apiBase,
      ops: [comment({ id: 'a', text: 'fix me' }), comment({ id: 'r', parentId: 'a', text: '', author: 'Sam', voice })],
    });
    expect(out).toContain('Reply (Sam): (voice note)');
    expect(out).toContain(`     - Voice note: ${apiBase}/f/${voice}`);
  });
});
