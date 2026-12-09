import { describe, expect, mock, test } from 'bun:test';
import type { CommentOp } from '@marklayer/types/ops';

mock.module('idb-keyval', () => ({
  createStore: () => ({}),
  get: async () => undefined,
  set: async () => {},
  del: async () => {},
}));
const { agentFix, announceAgentFix, seedAgentFixes } = await import('./checkFix');
const { operations } = await import('./ops');
const { announcement } = await import('./announce');

const op = (over: Partial<CommentOp>): CommentOp => ({
  id: 'c',
  tool: 'comment',
  color: '#000',
  lineWidth: 2,
  ts: 1,
  num: 1,
  text: 'x',
  x: 0,
  y: 0,
  ...over,
});
const agentReply = op({
  id: 'r',
  parentId: 'c',
  author: 'claude-code',
  assignedAgent: 'claude-code',
  text: 'Fixed it',
});

describe('agentFix', () => {
  test('a resolved thread whose last word is the agent is a fix to check', () => {
    expect(agentFix({ op: op({ status: 'resolved' }), replies: [agentReply] })).toEqual({
      agent: 'Claude',
      summary: 'Fixed it',
    });
  });

  test('a person replying after the agent means nothing is left to check', () => {
    const human = op({ id: 'h', parentId: 'c', author: 'Ada' });
    expect(agentFix({ op: op({ status: 'resolved' }), replies: [agentReply, human] })).toBeNull();
  });

  test('a person resolving their own thread is not an agent fix', () => {
    expect(agentFix({ op: op({ status: 'resolved' }), replies: [op({ parentId: 'c', author: 'Ada' })] })).toBeNull();
  });

  test('an approved thread is already checked', () => {
    expect(agentFix({ op: op({ status: 'approved' }), replies: [agentReply] })).toBeNull();
  });
});

describe('reading an agent fix out to a screen reader', () => {
  const heard = async () => {
    await Bun.sleep(60);
    const text = announcement.value;
    announcement.value = '';
    return text;
  };

  test('a fix already in the room when it loads stays quiet; one that lands live is read once', async () => {
    await heard(); // drain a toast another test left pending
    const reply = (id: string, parentId: string) => ({ ...agentReply, id, parentId });
    operations.value = [op({ id: 'old', status: 'resolved' }), reply('old-r', 'old'), op({ id: 'new' })];
    seedAgentFixes();
    announceAgentFix('old-r');
    expect(await heard()).toBe('');

    operations.value = [...operations.value, reply('new-r', 'new')];
    announceAgentFix('new-r');
    expect(await heard()).toBe('');

    operations.value = operations.value.map((o) => (o.id === 'new' ? { ...o, status: 'resolved' as const } : o));
    announceAgentFix('new');
    expect(await heard()).toBe('Claude resolved a comment: Fixed it');

    announceAgentFix('new');
    expect(await heard()).toBe('');
  });
});

describe('a thread the agent fixes twice', () => {
  test('is read out again after it was reopened and resolved a second time', async () => {
    const settle = async () => {
      await Bun.sleep(60);
      const text = announcement.value;
      announcement.value = '';
      return text;
    };
    await settle();
    const setStatus = (status: CommentOp['status']) => {
      operations.value = operations.value.map((o) => (o.id === 't' ? { ...o, status } : o));
      announceAgentFix('t');
    };
    operations.value = [op({ id: 't' }), { ...agentReply, id: 't-r1', parentId: 't' }];
    seedAgentFixes();
    setStatus('resolved');
    expect(await settle()).toBe('Claude resolved a comment: Fixed it');

    setStatus('open');
    operations.value = [...operations.value, { ...agentReply, id: 't-r2', parentId: 't', text: 'Fixed it properly' }];
    announceAgentFix('t-r2');
    setStatus('resolved');
    expect(await settle()).toBe('Claude resolved a comment: Fixed it properly');
  });
});
