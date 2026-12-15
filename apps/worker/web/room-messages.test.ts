import { beforeEach, describe, expect, test } from 'bun:test';
import { peers } from '@ext/lib/presence';
import { toasts } from '@ext/lib/toasts';
import { viewerRoomMessages } from './room-messages';
import { follow, followAcross, followingPeer, onFollowScroll } from './ui-state';

const cursor = (peerId: string, y: number) => ({ type: 'cursor', peerId, x: 0, y }) as const;

describe('viewerRoomMessages', () => {
  beforeEach(() => {
    followingPeer.value = null;
    followAcross.value = null;
    peers.value = new Map();
    onFollowScroll.value = null;
    toasts.value = [];
  });

  test('a presenter pulls the room and says why; stopping or leaving lets go', () => {
    const onMessage = viewerRoomMessages();
    onMessage({ type: 'flock', peerId: 'p1', name: 'Ana', on: true });
    expect(followingPeer.value).toBe('p1');
    expect(toasts.value.map((t) => t.message)).toEqual(['Ana is presenting — scroll to break away']);

    onMessage({ type: 'flock', peerId: 'p2', name: 'Bo', on: false });
    expect(followingPeer.value).toBe('p1');

    onMessage({ type: 'peer_leave', peerId: 'p1' });
    expect(followingPeer.value).toBeNull();
  });

  test('follow scrolls to the followed cursor only, at most once per window', () => {
    const scrolled: number[] = [];
    onFollowScroll.value = (y) => scrolled.push(y);
    followingPeer.value = 'p1';
    const onMessage = viewerRoomMessages();

    onMessage(cursor('p2', 10));
    onMessage(cursor('p1', 20));
    onMessage(cursor('p1', 30));
    expect(scrolled).toEqual([20]);
  });

  test('a followed peer who moves page is followed again by uid in the next room, not by connection id', () => {
    peers.value = new Map([['c1', { id: 'c1', uid: 'u-ana', name: 'Ana', color: '#f0f', cursor: null, lastSeen: 0 }]]);
    followingPeer.value = 'c1';
    viewerRoomMessages()({ type: 'moved', peerId: 'c1', page: 'page-2' });
    expect(followingPeer.value).toBeNull();
    expect(followAcross.value).toBe('u-ana');

    const next = viewerRoomMessages();
    next({ type: 'peer_join', peer: { id: 'c9', uid: 'u-bo', name: 'Bo', color: '#0f0' } });
    expect(followingPeer.value).toBeNull();
    next({ type: 'init', ops: [], peers: [{ id: 'c2', uid: 'u-ana', name: 'Ana', color: '#f0f' }] });
    expect(followingPeer.value).toBe('c2');
    expect(followAcross.value).toBeNull();
  });

  test('a move by someone we are not following pulls nobody', () => {
    peers.value = new Map([['c1', { id: 'c1', uid: 'u-ana', name: 'Ana', color: '#f0f', cursor: null, lastSeen: 0 }]]);
    followingPeer.value = 'c3';
    viewerRoomMessages()({ type: 'moved', peerId: 'c1', page: 'page-2' });
    expect(followingPeer.value).toBe('c3');
    expect(followAcross.value).toBeNull();
  });

  test('breaking away while a followed peer is between pages cancels the re-follow', () => {
    peers.value = new Map([['c1', { id: 'c1', uid: 'u-ana', name: 'Ana', color: '#f0f', cursor: null, lastSeen: 0 }]]);
    followingPeer.value = 'c1';
    viewerRoomMessages()({ type: 'moved', peerId: 'c1', page: 'page-2' });
    follow(null);
    viewerRoomMessages()({ type: 'peer_join', peer: { id: 'c2', uid: 'u-ana', name: 'Ana', color: '#f0f' } });
    expect(followingPeer.value).toBeNull();
  });
});
