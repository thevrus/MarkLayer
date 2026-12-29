import { agentQuestionOp, type PreviewCreated, type PreviewRequest, parseRoomRef } from '@marklayer/agent-tools';
import { hostedPagePath } from '@marklayer/brand/links';
import { nanoid } from 'nanoid';
import type { Env } from './env';
import { writeUpload } from './hosted-page';
import { roomAccess } from './lock/gate';
import { annotationStore } from './store';
import { withReservation } from './upload-budget';
import { classifyHtml } from './uploads';

/**
 * Open a review room for a preview build. One path for the share API and the
 * remote MCP endpoint, so a room made either way carries the same fields and
 * links into a version chain the same way.
 *
 * `fallbackPrevious` is the room the caller is already working in: an agent
 * that shares a new build from inside the last one's room chains to it without
 * having to name it.
 */
export async function createPreviewRoom({
  env,
  request,
  agentId,
  origin,
  headers,
  user,
  id = nanoid(),
  fallbackPrevious = null,
}: {
  env: Pick<Env['Bindings'], 'DB' | 'FILE_BUCKET' | 'UPLOAD_BUDGET'>;
  request: PreviewRequest;
  agentId: string;
  origin: string;
  /** The caller's request headers, checked against a named previous room's password. */
  headers: Headers;
  /** The account behind the call, when it is known without a cookie. */
  user?: { id: string };
  id?: string;
  fallbackPrevious?: string | null;
}): Promise<PreviewCreated | { error: string; taken?: boolean }> {
  let previousId = fallbackPrevious;
  if (request.previous) {
    try {
      previousId = parseRoomRef(request.previous);
    } catch (e) {
      return { error: e instanceof Error ? e.message : 'invalid previous room' };
    }
    // Naming a room is the proof of holding it, and a protected room's id alone proves nothing.
    if (previousId !== fallbackPrevious && !(await roomAccess({ db: env.DB, id: previousId, headers, user })).open) {
      return { error: 'the previous room is password-protected; unlock it or send its password' };
    }
  }
  const page = request.html === undefined ? null : htmlUpload(request.html);
  if (page && 'error' in page) return page;
  const url = request.url ?? (page ? hostedPagePath(page.id) : null);
  if (url === null) return { error: 'pass exactly one of url or html' };
  const ops = (request.questions ?? []).map((question) => agentQuestionOp({ id: nanoid(), question, agentId }));
  const createRoom = () =>
    annotationStore(env.DB).createPreview({
      id,
      ops,
      previousId,
      preview: {
        url,
        title: request.title,
        note: request.note ?? null,
        repo: request.repo ?? null,
        branch: request.branch ?? null,
        sha: request.sha ?? null,
      },
    });
  // Reserved before the room is made, so a day with no budget left refuses cleanly rather than
  // leaving a room with no page; stored only once the room exists, so a refused id leaves no orphan.
  const result = page
    ? await withReservation({ env, ask: { bytes: page.body.byteLength, puts: 1, site: true } }, async (reservation) => {
        const made = await createRoom();
        if (made.created) await writeUpload({ env, ...page });
        else await reservation.release();
        return made;
      })
    : await createRoom();
  if (!result) return { error: "today's upload limit has been reached; pass a url, or send html again tomorrow" };
  if (!result.created) {
    return result.reason === 'taken'
      ? { error: 'that share id is already a room', taken: true }
      : { error: 'share id too short to create a room at' };
  }
  return { id, url: `${origin}/s/${id}`, version: result.version, previous: result.previousId };
}

/** An `html` input as an upload to store, or why it was refused; held to the same check as an HTML file. */
function htmlUpload(html: string): { id: string; body: Uint8Array; contentType: string } | { error: string } {
  const body = new TextEncoder().encode(html);
  const verdict = classifyHtml(body);
  if ('status' in verdict) return { error: verdict.message };
  return { id: nanoid(), body, contentType: verdict.contentType };
}
