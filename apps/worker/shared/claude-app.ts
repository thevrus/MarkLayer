// Every claude.ai page is a login-bound app shell: proxied, it renders Claude's own 404, never the artifact.
const CLAUDE_APP_HOSTS = ['claude.ai', 'claude.site'];

export function isClaudeAppUrl(url: string | URL): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return CLAUDE_APP_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
  } catch {
    return false;
  }
}

export const CLAUDE_APP_ADVICE = 'Save the artifact as an HTML file and upload it under the HTML tab instead.';
