import { describe, expect, test } from 'bun:test';
import { ANALYTICS_KEY_META } from '../shared/analytics-key';
import { shellResponse } from './shell';
import { fakeEnv } from './test-env';

const HTML = '<!DOCTYPE html><html><head><title>t</title></head><body>b</body></html>';

async function shellFor(key?: string): Promise<Response> {
  const env = fakeEnv({ POSTHOG_KEY: key });
  env.ASSETS.fetch = async () => new Response(HTML, { headers: { 'Content-Type': 'text/html', ETag: '"stored"' } });
  return shellResponse({ env, url: 'https://marklayer.app/s/abc' });
}

describe('the analytics key in the shell', () => {
  test('is in the head when the worker has a project key', async () => {
    const res = await shellFor('phc_test');
    expect(await res.text()).toContain(`<meta name="${ANALYTICS_KEY_META}" content="phc_test"></head>`);
    expect(res.headers.get('Content-Type')).toBe('text/html');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.has('ETag')).toBe(false);
  });

  test('never carries a key that is not a public project key', async () => {
    for (const key of [undefined, 'phx_personal', 'phc_"><script>']) {
      expect(await (await shellFor(key)).text()).toBe(HTML);
    }
  });
});
