import type { HonoRequest } from 'hono';

/**
 * A request for a service worker's script. One registered from a stranger's bytes on our origin would outlive
 * the frame and answer for us on later visits, so every route serving such bytes refuses it.
 * `Service-Worker: script` is how a browser without that `Sec-Fetch-Dest` value says the same.
 */
export const isServiceWorkerScript = (req: HonoRequest): boolean =>
  req.header('Sec-Fetch-Dest') === 'serviceworker' || req.header('Service-Worker') === 'script';
