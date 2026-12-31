import { hostedPagePath, isUploadId, uploadPath } from '@marklayer/brand/links';
import {
  HTML_CONTENT_TYPE,
  isVideoType,
  MAX_UPLOAD_BYTES,
  MAX_VIDEO_BYTES,
  MAX_VOICE_BYTES,
  MAX_ZIP_BYTES,
} from '@marklayer/types/uploads';
import { cors } from 'hono/cors';
import { Hono } from 'hono/tiny';
import { storeClip } from './clip-upload';
import { toBase64 } from './encoding';
import type { Env } from './env';
import { storeUpload } from './hosted-page';
import { overRateLimit } from './rate-limit';
import { ensureSample } from './samples';
import { storeSite } from './site-bundle';
import { uploadStore } from './store';
import { BUDGET_SPENT } from './upload-budget';
import {
  classifyUpload,
  extensionFor,
  isUploadType,
  rangedGet,
  readCapped,
  spanHeaders,
  transcriptionSource,
  unsatisfiable,
} from './uploads';

const app = new Hono<Env>();

// Wildcard and credential-less, like `/api`: the id is the token, and an embedded widget uploads cross-origin.
// `/f/:id` leaves out `/transcribe`, which feeds a paid model.
app.use('/f', cors());
app.use('/f/:id', cors());

// Anonymous file upload, so a share can annotate a local PDF or image and not
// just a public URL. The id itself is the access token, same as an annotation's.
app.post('/f', async (c) => {
  const kind = c.req.query('kind');
  // Before the body is read: a refused upload should cost a request, not ten megabytes of one.
  // A page is rendered, a zip unpacked and a video is large, so those answer to a tighter limit of their own.
  const costly = kind === 'html' || kind === 'zip' || kind === 'clip';
  const limiter = costly ? c.env.SITE_UPLOAD_LIMITER : c.env.UPLOAD_LIMITER;
  if (await overRateLimit({ limiter, req: c.req })) return c.text('Too many requests', 429);
  if (!c.req.raw.body) return c.text('Empty body', 400);
  // A video to review: streamed into storage, since two copies of it would not fit in memory.
  if (kind === 'clip') {
    const length = Number(c.req.header('Content-Length'));
    const clip = await storeClip({ env: c.env, stream: c.req.raw.body, length });
    return 'status' in clip ? c.text(clip.message, clip.status) : c.json({ id: clip.id, url: uploadPath(clip.id) });
  }
  const cap = kind === 'video' ? MAX_VIDEO_BYTES : kind === 'zip' ? MAX_ZIP_BYTES : MAX_UPLOAD_BYTES;
  const body = await readCapped({ stream: c.req.raw.body, cap });
  if (!body) return c.text('File too large', 413);

  // A page with its assets: unpacked here, once, into the files `/h/{id}/…` serves.
  if (kind === 'zip') {
    const site = await storeSite({ env: c.env, zip: body });
    return 'status' in site ? c.text(site.message, site.status) : c.json(site);
  }

  // Sniff the real bytes, never the client's declared Content-Type: this type is
  // what `/f/{id}` will later hand a browser on our own origin.
  const verdict = classifyUpload({ bytes: body, kind });
  if ('status' in verdict) return c.text(verdict.message, verdict.status);
  const { contentType } = verdict;

  const id = await storeUpload({ env: c.env, body, contentType });
  if (id === null) return c.text(BUDGET_SPENT.message, BUDGET_SPENT.status);
  return c.json({ id, url: contentType === HTML_CONTENT_TYPE ? hostedPagePath(id) : uploadPath(id) });
});

app.get('/f/:id', async (c) => {
  const id = c.req.param('id');
  if (!isUploadId(id)) return c.notFound();

  await ensureSample({ env: c.env, id, url: c.req.url });

  // Safari will not play an `<audio>` from a server that cannot answer a range
  // request, so a Range header is honoured for every stored type.
  const found = await rangedGet({ bucket: c.env.FILE_BUCKET, key: id, header: c.req.header('Range') });
  if (found.kind === 'missing') return c.notFound();
  if (found.kind === 'unsatisfiable') return unsatisfiable(found.size);
  const { object, span } = found;

  // Written by the upload route, but re-checked rather than echoed: this value
  // becomes a `Content-Type` the browser acts on.
  const stored = object.httpMetadata?.contentType;
  if (!isUploadType(stored)) return c.notFound();

  // Push the retention clock back without delaying the response. Once per read, not
  // once per range: an `<audio>` seeking issues a request for every jump.
  if (!span || span.start === 0) c.executionCtx.waitUntil(uploadStore(c.env.DB).touch(id));

  return new Response(object.body, {
    status: span ? 206 : 200,
    headers: {
      'Content-Type': stored,
      // Load-bearing: without this, a sniffing browser could treat the bytes at
      // this URL as something other than what they were stored as and execute
      // them as the app's own origin.
      'X-Content-Type-Options': 'nosniff',
      'Content-Disposition': `inline; filename="document.${extensionFor(stored)}"`,
      'Cache-Control': 'public, max-age=31536000, immutable',
      'Accept-Ranges': 'bytes',
      ...(span && spanHeaders({ span, size: object.size })),
    },
  });
});

// Transcribes one stored voice or video note. Its own route rather than part of `POST /f`:
// the upload stays a plain, fast store that a model outage cannot fail, and the
// client decides whether to wait on text. The id is the access token, as for `GET`.
app.post('/f/:id/transcribe', async (c) => {
  const id = c.req.param('id');
  if (!isUploadId(id)) return c.notFound();

  // A transcript is stored on first success, so a repeat call never reruns the model.
  const uploads = uploadStore(c.env.DB);
  const cached = await uploads.transcript(id);
  if (cached !== null) return c.json({ text: cached });

  if (await overRateLimit({ limiter: c.env.TRANSCRIBE_LIMITER, req: c.req })) return c.text('Too many requests', 429);

  // `head`, not `get`: a video's own bytes are never read, only the audio track sent with the call.
  const head = await c.env.FILE_BUCKET.head(id);
  if (!head) return c.notFound();
  const stored = head.httpMetadata?.contentType;
  const body =
    stored && isVideoType(stored)
      ? await readCapped({ stream: c.req.raw.body, cap: MAX_VOICE_BYTES })
      : new Uint8Array(0);
  if (!body) return c.text('Audio track too large', 413);
  const source = transcriptionSource({ stored, body });
  if (typeof source === 'object') return c.text(source.message, source.status);
  const audio = source === 'body' ? body : await (await c.env.FILE_BUCKET.get(id))?.arrayBuffer();
  if (!audio) return c.notFound();

  try {
    const { text } = await c.env.AI.run('@cf/openai/whisper-large-v3-turbo', {
      audio: toBase64(new Uint8Array(audio)),
    });
    const transcript = text.trim();
    await uploads.setTranscript({ id, text: transcript });
    return c.json({ text: transcript });
  } catch (err) {
    // Distinct from an empty transcript so the client can say so; the audio is already stored.
    console.error('transcription failed', err);
    return c.text('Transcription unavailable', 503);
  }
});

export { app as uploadRoutes };
