import { isAgentPeer } from '@marklayer/types/agents';
import { computed } from '@preact/signals';
import { localUser } from './identity';
import { peers } from './presence';

/** How many stamps the library ships (pinned in the test); faces are dealt as indices so this module never loads it. */
export const FACE_COUNT = 16;

/** FNV-1a: cheap, and spreads short nanoids evenly over the faces. */
function hash(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const homeFace = (seed: string) => hash(seed) % FACE_COUNT;

/**
 * Who is in the room now, each dealt a face no one else holds. Sorted by uid so
 * every viewer deals the same hand; a collision steps to the next free face.
 */
const dealt = computed(() => {
  const people = new Map<string, string>([[localUser.id, localUser.name]]);
  for (const p of peers.value.values()) if (p.uid && !isAgentPeer(p.id)) people.set(p.uid, p.name);
  const faceByUid = new Map<string, number>();
  const uidByName = new Map<string, string>();
  const taken = new Set<number>();
  for (const uid of [...people.keys()].sort()) {
    const start = hash(uid);
    let face = homeFace(uid);
    for (let step = 0; step < FACE_COUNT; step++) {
      const candidate = (start + step) % FACE_COUNT;
      if (!taken.has(candidate)) {
        face = candidate;
        break;
      }
    }
    taken.add(face);
    faceByUid.set(uid, face);
    const name = people.get(uid);
    if (name && !uidByName.has(name)) uidByName.set(name, uid);
  }
  return { faceByUid, uidByName };
});

/**
 * The stamp for a person. Seeded by their random per-browser id, not their name,
 * so two people both called "Sneaky Puffin" still look different; a bare name is
 * matched against the room first and hashed only when nobody there carries it.
 */
export function faceOf({ uid, name }: { uid?: string; name: string }): number {
  const { faceByUid, uidByName } = dealt.value;
  const id = uid ?? uidByName.get(name);
  if (id) return faceByUid.get(id) ?? homeFace(id);
  return homeFace(name);
}
