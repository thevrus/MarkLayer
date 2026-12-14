import { isAgentPeer } from '@marklayer/types/agents';
import { computed } from '@preact/signals';
import { STAMPS_AVATARS } from '@winkfold/avatars/stamps';
import { localUser } from './identity';
import { peers } from './presence';

const FACES = STAMPS_AVATARS.map((a) => a.id);

/** FNV-1a: cheap, and spreads short nanoids evenly over 16 faces. */
function hash(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const homeFace = (seed: string) => FACES[hash(seed) % FACES.length] ?? '';

/**
 * Who is in the room now, each dealt a face no one else holds. Sorted by uid so
 * every viewer deals the same hand; a collision steps to the next free face.
 */
const dealt = computed(() => {
  const people = new Map<string, string>([[localUser.id, localUser.name]]);
  for (const p of peers.value.values()) if (p.uid && !isAgentPeer(p.id)) people.set(p.uid, p.name);
  const faceByUid = new Map<string, string>();
  const uidByName = new Map<string, string>();
  const taken = new Set<string>();
  for (const uid of [...people.keys()].sort()) {
    const start = hash(uid);
    let face = homeFace(uid);
    for (let step = 0; step < FACES.length; step++) {
      const candidate = FACES[(start + step) % FACES.length] ?? face;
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
export function faceOf({ uid, name }: { uid?: string; name: string }): string {
  const { faceByUid, uidByName } = dealt.value;
  const id = uid ?? uidByName.get(name);
  if (id) return faceByUid.get(id) ?? homeFace(id);
  return homeFace(name);
}
