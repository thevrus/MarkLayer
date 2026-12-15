import { afterEach, expect, test } from 'bun:test';
import { FACE_COUNT, faceOf } from './faces';
import { localUser } from './identity';
import { peers } from './presence';
import { STAMPS_AVATARS } from './stamps';
import type { Peer } from './types';

const peer = (uid: string, name: string): Peer => ({
  id: `p-${uid}`,
  uid,
  name,
  color: '#000',
  cursor: null,
  lastSeen: 0,
});

afterEach(() => {
  peers.value = new Map();
});

test('two people with one name get faces from their ids, not the name', () => {
  const faces = new Set(['a1', 'b2', 'c3', 'd4', 'e5', 'f6'].map((uid) => faceOf({ uid, name: 'Sneaky Puffin' })));
  expect(faces.size).toBeGreaterThan(1);
});

test('nobody in the room shares a face', () => {
  const room = Array.from({ length: 12 }, (_, i) => peer(`uid-${i}`, `Person ${i}`));
  peers.value = new Map(room.map((p) => [p.id, p]));
  const faces = [
    faceOf({ uid: localUser.id, name: localUser.name }),
    ...room.map((p) => faceOf({ uid: p.uid, name: p.name })),
  ];
  expect(new Set(faces).size).toBe(faces.length);
});

test('a bare name finds the face its owner was dealt', () => {
  const ada = peer('ada-uid', 'Ada');
  peers.value = new Map([[ada.id, ada]]);
  expect(faceOf({ name: 'Ada' })).toBe(faceOf({ uid: 'ada-uid', name: 'Ada' }));
});

test('deals over exactly the stamps the library ships', () => {
  // More stamps than FACE_COUNT go unused; fewer wrap two people onto one face.
  expect(STAMPS_AVATARS.length).toBe(FACE_COUNT);
});
