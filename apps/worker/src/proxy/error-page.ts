import type { HonoRequest } from 'hono';
import { FRAME_MESSAGE } from '../../shared/frame-names';
import type { PROXY_ERRORS } from '../../shared/proxy-errors';

type ProxyError = (typeof PROXY_ERRORS)[keyof typeof PROXY_ERRORS];

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * One of the proxy's own errors. Plain text, as it always was, except to a frame: the viewer
 * framing it cannot read the body once the page has its own origin, so it is posted the label.
 */
export function proxyErrorResponse({
  req,
  error,
  status,
}: {
  req: HonoRequest;
  error: ProxyError;
  status: 400 | 415 | 422 | 429 | 502;
}): Response {
  if (req.header('Sec-Fetch-Dest') !== 'iframe') {
    return new Response(error.message, { status, headers: { 'Content-Type': 'text/plain; charset=UTF-8' } });
  }
  const message = JSON.stringify({ type: FRAME_MESSAGE.proxyError, label: error.label });
  const origin = JSON.stringify(new URL(req.url).origin);
  const html = `<!doctype html><meta charset="utf-8"><pre>${escapeHtml(error.message)}</pre><script>window.parent.postMessage(${message},${origin})</script>`;
  return new Response(html, { status, headers: { 'Content-Type': 'text/html; charset=UTF-8' } });
}
