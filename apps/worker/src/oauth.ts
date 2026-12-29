import { AuthorizationError, OAuthAuthorizationServer, OAuthResourceServer } from '@cloudflare/workers-oauth-provider';
import { LOGIN_TOKEN_TTL_SECONDS } from '@marklayer/brand';
import type { Context } from 'hono';
import { setCookie } from 'hono/cookie';
import { csrf } from 'hono/csrf';
import { Hono } from 'hono/tiny';
import { DAY_SECONDS } from '../shared/accounts';
import { handleAccountMcpRequest } from './account-mcp';
import { AUTHORIZE_PATH, NEXT_COOKIE } from './auth/next';
import { userFromCookieHeader } from './auth/session';
import type { Env } from './env';
import { escapeHtml, HTML_HEADERS, page } from './html';
import { captureServer } from './posthog';
import { overRateLimit } from './rate-limit';

/**
 * OAuth in front of the account-wide MCP endpoint, over the magic-link sign-in that already exists. The library
 * owns the protocol (discovery, registration, PKCE, tokens in KV); this file owns who is asking and whether they
 * said yes. Off until an `OAUTH_KV` namespace is bound: see CLAUDE.md.
 */
export const ACCOUNT_MCP_PATH = '/api/mcp';
/**
 * The issuer has a path so discovery lives at `/.well-known/oauth-authorization-server/auth`. At the root, a client
 * refused by a password-protected `/s/:id/mcp` would find it and ask the owner to sign in to the wrong thing.
 */
const ISSUER_PATH = '/auth';
/** One scope: a grant is for the account's boards or it is not made. */
const SCOPE = 'boards';

type Bindings = Env['Bindings'];
interface GrantProps {
  userId: string;
}

function createRoles(origin: string) {
  const issuer = `${origin}${ISSUER_PATH}`;
  const resource = `${origin}${ACCOUNT_MCP_PATH}`;
  const authorization = new OAuthAuthorizationServer<Bindings>({
    issuer,
    resources: [resource],
    defaultResource: resource,
    clientRegistrationEndpoint: `${issuer}/oauth/register`,
    scopesSupported: [SCOPE],
    // An agent in use stays connected; one left alone for a month has to ask again.
    refreshTokenIdleTTL: 30 * DAY_SECONDS,
  });
  const boards = new OAuthResourceServer<Bindings, GrantProps>({
    handler: {
      fetch: (request, env, ctx) => handleAccountMcpRequest({ request, env, ctx, userId: ctx.props.userId }),
    },
    validateToken: (env) => (audience, token) => authorization.validateToken<GrantProps>(audience, token, env),
    resourceMetadata: { resource, authorization_servers: [issuer], resource_name: 'MarkLayer' },
    requiredScopes: [SCOPE],
  });
  return { origin, authorization, boards };
}

let roles: ReturnType<typeof createRoles> | null = null;

/** Null when the feature is off, or on any host but the app's own: tokens and discovery name one origin. */
function rolesFor({ env, url }: { env: Bindings; url: string }): ReturnType<typeof createRoles> | null {
  const { origin } = new URL(url);
  if (!env.OAUTH_KV || origin !== (env.APP_ORIGIN ?? origin)) return null;
  if (roles?.origin !== origin) roles = createRoles(origin);
  return roles;
}

const html = ({
  title,
  body,
  status = 200,
  headers,
}: {
  title: string;
  body: string;
  status?: number;
  headers?: Headers;
}) => {
  const all = new Headers(headers);
  for (const [name, value] of Object.entries(HTML_HEADERS)) all.set(name, value);
  all.set('Content-Security-Policy', "frame-ancestors 'none'");
  all.set('X-Frame-Options', 'DENY');
  // Severs the handle a page that opened this one in a popup would otherwise press Allow through.
  all.set('Cross-Origin-Opener-Policy', 'same-origin');
  return new Response(page({ title: `${title} · MarkLayer`, body }), { status, headers: all });
};

const problem = (message: string) =>
  html({
    title: 'Can’t connect',
    status: 400,
    body: `<h1>Can’t connect this agent</h1><p>${escapeHtml(message)}</p><small>Go back to your agent and start connecting again.</small>`,
  });

function signInPage(): Response {
  const body = `<h1>Sign in to connect your agent</h1>
<p id="m" role="status">We’ll email you a link. Open it in this browser and you’ll come back here.</p>
<form class="stack" id="f"><input type="email" name="email" aria-label="Email" placeholder="you@example.com" autocomplete="email" required autofocus><button type="submit">Email me a link</button></form>
<script>
document.getElementById('f').addEventListener('submit',async e=>{
  e.preventDefault();
  const m=document.getElementById('m'),b=e.target.querySelector('button');
  const r=await fetch('/auth/request',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:e.target.email.value})}).catch(()=>null);
  const j=r?await r.json().catch(()=>({})):{};
  m.textContent=r&&r.ok?'Check your inbox for the link.':j.error||'Something went wrong. Try again.';
  if(!r||!r.ok)setTimeout(()=>{b.disabled=false});
});
</script>`;
  return html({ title: 'Sign in', body });
}

type Consent = { clientName: string; redirectHost: string; redirectIsLoopback: boolean };

function consentPage({
  details,
  email,
  handle,
  headers,
}: {
  details: Consent;
  email: string;
  handle: string;
  headers: Headers;
}): Response {
  // Every string here came from the client, which registered itself and may claim any name.
  const name = escapeHtml(details.clientName.slice(0, 80));
  const destination = details.redirectIsLoopback
    ? 'Access goes to an app on this computer. Allow it only if you just started connecting one.'
    : `Access goes to <strong>${escapeHtml(details.redirectHost)}</strong>.`;
  const body = `<h1>Let ${name} use your boards?</h1>
<p>It could list the boards saved to ${escapeHtml(email)}, open new ones, and read, write and resolve comments on them.</p>
<p>${destination} MarkLayer has not verified this app’s name.</p>
<form class="stack" method="post"><input type="hidden" name="handle" value="${escapeHtml(handle)}"><button name="decision" value="allow">Allow</button><button name="decision" value="deny">Cancel</button></form>
<small>You can disconnect it at any time from Your links.</small>`;
  return html({ title: 'Connect an agent', body, headers });
}

const app = new Hono<Env>();

const signedIn = (c: Context<Env>) => userFromCookieHeader({ header: c.req.header('Cookie') ?? null, db: c.env.DB });

/** Hono types its context by the few members it uses; at runtime it is the platform's own, which the library asks for. */
const isWorkersContext = (ctx: unknown): ctx is ExecutionContext =>
  typeof ctx === 'object' && ctx !== null && 'waitUntil' in ctx && 'passThroughOnException' in ctx;

/** Discovery and the protocol's own endpoints, answered whole by the library. */
const protocol = (role: 'authorization' | 'boards') => async (c: Context<Env>) => {
  const served = rolesFor({ env: c.env, url: c.req.url });
  if (!served) return c.json({ error: 'not found' }, 404);
  const ctx: unknown = c.executionCtx;
  if (!isWorkersContext(ctx)) throw new Error('no execution context');
  return served[role].fetch(c.req.raw, c.env, ctx);
};
const limited = (role: 'authorization' | 'boards') => async (c: Context<Env>) =>
  (await overRateLimit({ limiter: c.env.ROOM_LIMITER, req: c.req }))
    ? c.text('Too many requests', 429)
    : protocol(role)(c);

app.all(`/.well-known/oauth-protected-resource${ACCOUNT_MCP_PATH}`, protocol('boards'));
app.all(`/.well-known/oauth-authorization-server${ISSUER_PATH}`, protocol('authorization'));
app.all(`${ISSUER_PATH}/oauth/token`, limited('authorization'));
app.all(`${ISSUER_PATH}/oauth/register`, limited('authorization'));
app.all(ACCOUNT_MCP_PATH, limited('boards'));

/**
 * A proxied page runs its scripts on this origin, so to it this page is same-origin: it could fetch the form, read
 * the handle and approve itself. Only a real top-level navigation gets an answer; a script cannot forge that header,
 * and a browser too old to send it is refused.
 */
app.use(AUTHORIZE_PATH, async (c, next) => {
  if (c.req.header('Sec-Fetch-Dest') !== 'document') return problem('Open this page in an up-to-date browser tab.');
  await next();
});

app.get(AUTHORIZE_PATH, async (c) => {
  const served = rolesFor({ env: c.env, url: c.req.url });
  if (!served) return c.json({ error: 'not found' }, 404);
  const oauth = served.authorization.getOAuthApi(c.env);
  try {
    const request = await oauth.parseAuthRequest(c.req.raw);
    const user = await signedIn(c);
    if (!user) {
      const url = new URL(c.req.url);
      const response = signInPage();
      c.res = response;
      setCookie(c, NEXT_COOKIE, `${url.pathname}${url.search}`, {
        httpOnly: true,
        secure: url.protocol === 'https:',
        sameSite: 'Lax',
        path: '/auth',
        maxAge: LOGIN_TOKEN_TTL_SECONDS,
      });
      return c.res;
    }
    const details = await oauth.describeConsent(request);
    const { handle, headers } = await oauth.beginConsent(request);
    return consentPage({ details, email: user.email, handle, headers });
  } catch (error) {
    if (!(error instanceof AuthorizationError)) throw error;
    // Set only once the client and its exact redirect address have been checked.
    return error.redirectTo ? c.redirect(error.redirectTo, 302) : problem(error.description);
  }
});

app.post(AUTHORIZE_PATH, csrf(), async (c) => {
  const served = rolesFor({ env: c.env, url: c.req.url });
  if (!served) return c.json({ error: 'not found' }, 404);
  const user = await signedIn(c);
  if (!user) return problem('You were signed out.');
  const form = await c.req.formData();
  const handle = String(form.get('handle') ?? '');
  const oauth = served.authorization.getOAuthApi(c.env);
  try {
    if (form.get('decision') !== 'allow') {
      const { headers } = await oauth.denyConsent(c.req.raw, handle);
      return new Response(null, { status: 302, headers });
    }
    const { request, headers } = await oauth.approveConsent(c.req.raw, handle, { scope: [SCOPE] });
    const client = await oauth.lookupClient(request.clientId);
    const props: GrantProps = { userId: user.id };
    const { redirectTo } = await oauth.completeAuthorization({
      request,
      userId: user.id,
      metadata: { name: client?.clientName?.slice(0, 80) ?? null },
      scope: request.scope,
      props,
    });
    captureServer(c.env, c.executionCtx, 'agent_connected', {});
    headers.set('Location', redirectTo);
    return new Response(null, { status: 302, headers });
  } catch (error) {
    if (error instanceof AuthorizationError) return problem(error.description);
    throw error;
  }
});

/** What the dashboard's agent panel shows. `url` is null while the feature is off, which hides the panel. */
app.get('/auth/agents', async (c) => {
  const user = await signedIn(c);
  if (!user) return c.json({ error: 'Sign in first.' }, 401);
  const served = rolesFor({ env: c.env, url: c.req.url });
  if (!served) return c.json({ url: null, agents: [] }, 200);
  const { items } = await served.authorization.getOAuthApi(c.env).listUserGrants(user.id);
  const agents = items.map(({ id, metadata, createdAt }) => ({
    id,
    name: metadata?.name ?? 'Unnamed agent',
    createdAt,
  }));
  return c.json({ url: `${served.origin}${ACCOUNT_MCP_PATH}`, agents }, 200);
});

app.delete('/auth/agents/:id', async (c) => {
  const user = await signedIn(c);
  if (!user) return c.json({ error: 'Sign in first.' }, 401);
  const served = rolesFor({ env: c.env, url: c.req.url });
  // Keyed by both, so another person's grant id reaches nothing.
  await served?.authorization.getOAuthApi(c.env).revokeGrant(c.req.param('id'), user.id);
  return c.json({ ok: true }, 200);
});

export { app as oauthRoutes };
