import type { Context } from 'hono';
import { canEditLink } from '../../shared/accounts';
import { userFromCookieHeader } from '../auth';
import type { Env } from '../env';
import { annotationStore } from '../store';

/** Who may change where a room posts: anyone who may edit it, which on a view-only link means its owner. */
export async function editRights({ c, roomId }: { c: Context<Env>; roomId: string }) {
  const [meta, user] = await Promise.all([
    annotationStore(c.env.DB).getMeta(roomId),
    userFromCookieHeader({ header: c.req.header('cookie') ?? null, db: c.env.DB }),
  ]);
  if (!meta) return null;
  return { canEdit: canEditLink({ ...meta, userId: user?.id }), userId: user?.id ?? null };
}
