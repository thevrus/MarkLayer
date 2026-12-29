/** Where a sign-in that began on the agent consent page should return to, held while the mail is on its way. */
export const NEXT_COOKIE = 'ml_next';
export const AUTHORIZE_PATH = '/auth/authorize';

/** The path to return to, or null. Only the consent page is ever a destination, so the cookie cannot send anyone elsewhere. */
export function safeNext(value: string | undefined): string | null {
  return value?.startsWith(`${AUTHORIZE_PATH}?`) ? value : null;
}
