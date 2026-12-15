import type { Env } from '../../env';
import { errorRelayScript } from '../../error-relay';
import type { FetchedPage } from '../fetch';
import type { UrlRouting } from '../rewrite';
import { blockedNotice } from './blocked';
import { frameAgentScript } from './frame-agent';
import { historyGuardScript } from './history';
import { keysScript } from './keys';
import { linksScript } from './links';
import { readyScript } from './ready';
import { scrollBridgeScript } from './scroll-bridge';
import { signInGuardScript } from './sign-in';

/**
 * The block every proxied or uploaded page starts with, opened by its routing's own head. Order
 * is load-bearing: `ml-ready` follows `ml-blocked` so a viewer that hears ready has already heard any refusal,
 * and the frame agent's hello comes after both.
 */
export function injectedHead({
  resp,
  routing,
  selfOrigin,
  env,
}: {
  resp: FetchedPage;
  routing: UrlRouting;
  selfOrigin: string;
  env: Env['Bindings'];
}): string {
  return [
    routing.head,
    errorRelayScript(selfOrigin),
    historyGuardScript(),
    linksScript({ selfOrigin }),
    signInGuardScript(),
    scrollBridgeScript({ selfOrigin }),
    keysScript({ selfOrigin }),
    blockedNotice({ resp, env, selfOrigin }),
    readyScript({ selfOrigin, url: resp.finalUrl }),
    frameAgentScript({ selfOrigin }),
  ].join('');
}
