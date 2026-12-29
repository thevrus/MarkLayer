// Inlined into every shell by vite.config.ts, because it covers the scripts that would otherwise carry it.
// Mid-deploy the page and its scripts can come from different versions; a reload picks again.
(() => {
  const KEY = 'marklayer:entry-retry';
  const DELAYS = [500, 1500, 3000];
  let reloading = false;
  addEventListener(
    'error',
    ({ target }) => {
      const entry = target instanceof HTMLScriptElement && target.type === 'module';
      const styles = target instanceof HTMLLinkElement && target.rel === 'stylesheet';
      const url = entry ? target.src : styles ? target.href : '';
      if (reloading || !url.startsWith(`${location.origin}/assets/`)) return;
      try {
        const last = JSON.parse(sessionStorage.getItem(KEY) || '{}');
        const tries = Date.now() - last.at < 60_000 ? last.tries : 0;
        // Spent: offline, or a blocker. The prerendered page stays as it is.
        if (tries >= DELAYS.length) return;
        sessionStorage.setItem(KEY, JSON.stringify({ at: Date.now(), tries: tries + 1 }));
        reloading = true;
        setTimeout(() => location.reload(), DELAYS[tries]);
      } catch {
        // Without storage nothing would bound the reloads.
      }
    },
    true,
  );
})();
