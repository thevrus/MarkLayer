import { describe, expect, test } from 'bun:test';
import { MAX_HTML_BYTES } from '@marklayer/types/uploads';
import { MARKLAYER_MARKER } from '../shared/frame-protocol';
import { hostedPageRoutes } from './hosted-page';
import { FakeBucket, FakeExecutionContext, FakeObject, fakeEnv } from './test-env';
import { uploadRoutes } from './upload-routes';
import { classifyHtml } from './uploads';

const ID = 'abcdefghijklmnopqrstu';
const PAGE = '<!doctype html><html><body><h1>Pricing</h1></body></html>';
const encode = (s: string) => new TextEncoder().encode(s);

const storing = (contentType: string) =>
  fakeEnv({ FILE_BUCKET: new FakeBucket({ get: async () => new FakeObject({ data: encode(PAGE), contentType }) }) });

describe('classifyHtml', () => {
  test('takes a page, a leading BOM and whitespace included', () => {
    expect(classifyHtml(encode(`\uFEFF\n  ${PAGE}`))).toEqual({ contentType: 'text/html' });
  });

  test('refuses a binary renamed .html, and text that is not markup', () => {
    expect(classifyHtml(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0xff, 0xfe]))).toMatchObject({ status: 415 });
    expect(classifyHtml(encode('just some notes'))).toMatchObject({ status: 415 });
  });

  test('refuses a page over the cap', () => {
    expect(classifyHtml(encode(`<p>${'x'.repeat(MAX_HTML_BYTES)}</p>`))).toMatchObject({ status: 413 });
  });
});

describe('GET /h/:id', () => {
  const get = ({ dest, env }: { dest: string; env: ReturnType<typeof fakeEnv> }) =>
    hostedPageRoutes.request(`/h/${ID}`, { headers: { 'Sec-Fetch-Dest': dest } }, env, new FakeExecutionContext());

  test('renders the page for the viewer frame, stamped like a proxied page', async () => {
    const res = await get({ dest: 'iframe', env: storing('text/html') });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-security-policy')).toBe("frame-ancestors 'self'");
    // A cached copy would answer a top-level visit without the frame check running.
    expect(res.headers.get('cache-control')).toBe('no-store');
    const body = await res.text();
    expect(body).toContain(MARKLAYER_MARKER);
    expect(body).toContain('<h1>Pricing</h1>');
  });

  test('will not be a page someone is sent to', async () => {
    const res = await get({ dest: 'document', env: storing('text/html') });
    expect(res.status).toBe(403);
  });

  test('renders only what was stored as a page', async () => {
    const res = await get({ dest: 'iframe', env: storing('application/pdf') });
    expect(res.status).toBe(404);
  });
});

test('GET /f/:id never hands an uploaded page back as a document', async () => {
  const res = await uploadRoutes.request(`/f/${ID}`, {}, storing('text/html'), new FakeExecutionContext());
  expect(res.status).toBe(404);
});
