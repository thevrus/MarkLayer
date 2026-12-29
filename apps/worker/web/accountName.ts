import { isRandomUserName, userName } from '@ext/lib/identity';
import { setUserName } from '@ext/lib/rename';
import { fetchOrNull } from '@marklayer/types/http';
import { effect } from '@preact/signals';
import { sessionResponseSchema, USER_NAME_MAX } from '../shared/accounts';

/** The name field applies as you type; the account is written once the typing stops. */
export const NAME_SAVE_SETTLE_MS = 800;

/**
 * Keeps the display name in step with the signed-in account, so it follows a person across browsers. The
 * account wins on load and a rename here is saved back. Signed out, it does nothing. Returns its disposer.
 */
export function syncAccountName(): () => void {
  let stop = () => {};
  let timer: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;

  void (async () => {
    const res = await fetchOrNull('/auth/me');
    const session = sessionResponseSchema.safeParse(await res?.json().catch(() => null));
    const user = session.success ? session.data.user : null;
    if (!user || disposed) return;
    let saved = user.name ?? null;
    if (saved) setUserName(saved);
    stop = effect(() => {
      const name = userName.value.slice(0, USER_NAME_MAX);
      clearTimeout(timer);
      // An account with no name yet keeps none until somebody types one.
      if (name === saved || (!saved && isRandomUserName(name))) return;
      timer = setTimeout(async () => {
        const res = await fetchOrNull('/auth/me', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name }),
        });
        if (res?.ok) saved = name;
      }, NAME_SAVE_SETTLE_MS);
    });
  })();

  return () => {
    disposed = true;
    stop();
    clearTimeout(timer);
  };
}
