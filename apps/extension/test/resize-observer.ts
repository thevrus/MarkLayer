/** happy-dom lays nothing out, so a box changing size is played by hand, and only to observers watching it. */
export function stubResizeObserver() {
  const Real = globalThis.ResizeObserver;
  const live = new Map<ResizeObserver, { callback: ResizeObserverCallback; targets: Set<Element> }>();
  globalThis.ResizeObserver = class implements ResizeObserver {
    constructor(callback: ResizeObserverCallback) {
      live.set(this, { callback, targets: new Set() });
    }
    observe(el: Element) {
      live.get(this)?.targets.add(el);
    }
    unobserve(el: Element) {
      live.get(this)?.targets.delete(el);
    }
    disconnect() {
      live.get(this)?.targets.clear();
    }
  };
  const on = (selector: string) =>
    [...live].filter(([, { targets }]) => [...targets].some((el) => el.matches(selector)));
  return {
    watching: (selector: string) => on(selector).length > 0,
    resized: (selector: string) => {
      for (const [observer, { callback }] of on(selector)) callback([], observer);
    },
    restore: () => {
      globalThis.ResizeObserver = Real;
    },
  };
}
