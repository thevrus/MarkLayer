/**
 * The proxy's own error bodies, paired with the short label the viewer reports as a
 * failure reason. A frame gets the label posted to it (`proxyErrorResponse`), so the
 * viewer never has to read, or match, the English.
 *
 * Kept free of server imports so the client bundle can share it without
 * dragging Hono in.
 */
export const PROXY_ERRORS = {
  missingUrl: { message: 'Missing ?url= parameter', label: 'missing-url' },
  invalidUrl: { message: 'Invalid URL', label: 'invalid-url' },
  badScheme: { message: 'Only HTTP(S) URLs are allowed', label: 'bad-scheme' },
  blockedHost: { message: 'Blocked URL', label: 'blocked-host' },
  fetchThrew: { message: 'Proxy error: failed to fetch the requested URL', label: 'fetch-threw' },
  tooManyRequests: { message: 'Too many requests', label: 'too-many-requests' },
  missingHost: { message: 'Missing host', label: 'missing-host' },
  subProxy: { message: 'Sub-proxy error', label: 'sub-proxy' },
  claudeApp: { message: 'Claude artifacts only open inside claude.ai', label: 'claude-app' },
  restricted: { message: 'This site is not available through MarkLayer', label: 'restricted-site' },
  media: { message: 'Video and audio files are not opened through MarkLayer', label: 'streamed-media' },
} as const;

export type ProxyErrorLabel = (typeof PROXY_ERRORS)[keyof typeof PROXY_ERRORS]['label'];

export const PROXY_ERROR_LABELS = Object.values(PROXY_ERRORS).map((error) => error.label);

/**
 * Firewalls the viewer has host-specific advice for; `FIREWALL_ADVICE` in web/viewerFrame.ts is
 * keyed by `id`, so a row here without advice fails the type check. A firewall is only named when
 * its challenge says so. SiteGround is here because its owner can't disable or even see the
 * challenge, so the generic "ask your host" copy misleads.
 */
export const FIREWALLS = [{ id: 'siteground', header: 'sg-captcha', path: /\/\.well-known\/sgcaptcha/i }] as const;

export type Firewall = (typeof FIREWALLS)[number]['id'];

export const FIREWALL_IDS = FIREWALLS.map((firewall) => firewall.id);

export function identifyFirewall({ headers, head }: { headers: Headers; head: string }): Firewall | null {
  return FIREWALLS.find(({ header, path }) => headers.has(header) || path.test(head))?.id ?? null;
}
