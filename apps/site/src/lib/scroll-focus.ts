/**
 * Make a sideways scroller reachable by keyboard, but only while it has somewhere to scroll:
 * a tab stop on a table that already fits does nothing. Chrome and Firefox do this themselves;
 * Safari does not, and none of them give the stop a name.
 */
export function wireScrollFocus(scrollers: Iterable<HTMLElement>): void {
  const sizes = new ResizeObserver((entries) => {
    for (const { target } of entries) {
      if (!(target instanceof HTMLElement)) continue;
      if (target.scrollWidth <= target.clientWidth) {
        for (const name of ['tabindex', 'role', 'aria-label']) target.removeAttribute(name);
        continue;
      }
      target.tabIndex = 0;
      target.setAttribute('role', 'group');
      target.setAttribute('aria-label', target.matches('pre') ? 'Code, scrolls sideways' : 'Table, scrolls sideways');
    }
  });
  for (const el of scrollers) sizes.observe(el);
}
