// The artifact API sits behind a bot challenge, so proxied claude.ai renders its own 404;
// claudeusercontent.com is the blank frame the shell posts the artifact into.
const CLAUDE_APP_HOSTS = ['claude.ai', 'claude.site', 'claudeusercontent.com'];

export function isClaudeAppUrl(url: string | URL): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return CLAUDE_APP_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
  } catch {
    return false;
  }
}

export const CLAUDE_APP_ADVICE = 'Save the artifact as an HTML file and upload it under the HTML tab instead.';
