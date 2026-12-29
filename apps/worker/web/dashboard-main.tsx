// Preact 11 appends `px` to numeric styles only where compat is loaded, and every overlay position is a bare number.
import 'preact/compat';
import { Toasts } from '@ext/components/Toasts';
import { initHost } from '@ext/lib/host';
import { render } from 'preact';
import { Route, Router, Switch, useLocation, useParams } from 'wouter-preact';
import { applyTheme } from './applyTheme';
import { ComparePage } from './compare/Compare';
import { AppBar } from './dashboard/AppBar';
import { Dashboard } from './dashboard/Dashboard';
import { SignIn } from './dashboard/SignIn';
import { claimLink, loadAgents, loadSession, sessionLoading, user } from './dashboard/session';
import { webHost } from './host';
import { Spinner } from './shared';
import './style.css';

initHost(webHost());

applyTheme();

/** The one thing on screen while a fetch decides what the screen is. */
function Waiting({ label }: { label: string }) {
  return (
    <div class="text-meta flex min-h-dvh items-center justify-center gap-item text-(--ds-gray-900)">
      <Spinner />
      {label}
    </div>
  );
}

/**
 * Where the viewer's "Save to my links" lands. Claiming needs a session, so an
 * unauthenticated arrival falls through to sign-in and the id survives in the
 * URL — after the magic link redirects back to `/app`, the person re-opens the
 * share link rather than losing the claim silently.
 */
function Claim() {
  const params = useParams();
  const [, navigate] = useLocation();
  const id = params.id;
  if (user.value && id) {
    void claimLink(id).then(() => navigate('/', { replace: true }));
    return <Waiting label="Saving…" />;
  }
  return <SignIn />;
}

/**
 * Signed out, the page is the sign-in card and nothing else — a bar carrying a
 * wordmark above a card that already carries one is the same mark twice.
 */
function Shell() {
  // Content is rendered, never revealed: a signed-out person sees the sign-in
  // form, not an empty page waiting on an effect that may not run.
  if (sessionLoading.value) return <Waiting label="Loading…" />;
  if (!user.value) {
    return (
      <Switch>
        <Route path="/claim/:id" component={Claim} />
        <Route>
          <SignIn />
        </Route>
      </Switch>
    );
  }
  return (
    <>
      <AppBar />
      <Toasts />
      <Switch>
        <Route path="/claim/:id" component={Claim} />
        <Route>
          <Dashboard />
        </Route>
      </Switch>
    </>
  );
}

function App() {
  return (
    <Router base="/app">
      <Switch>
        {/* Public and read-only, so it sits outside the session gate that Shell enforces. */}
        <Route path="/compare" component={ComparePage} />
        <Route>
          <main class="min-h-dvh bg-(--ds-background-100) text-(--ds-gray-1000)">
            <Shell />
          </main>
        </Route>
      </Switch>
    </Router>
  );
}

const root = document.getElementById('app');
if (root) {
  render(<App />, root);
  void loadSession().then(() => {
    if (user.value) void loadAgents();
  });
}
