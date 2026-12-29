import { cn } from '@marklayer/ui/cn';
import type { ComponentChildren } from 'preact';

/** The page column the rails are drawn on: nav, bands and footer all sit in it. */
export const FRAME_CLS = 'mx-auto w-full max-w-frame';
const GUTTER_CLS = 'px-section lg:px-band';

/**
 * One band of the page: a rule across the screen, two rails down the column, and
 * a handle where they cross, as ruler guides cross on the product's own canvas.
 */
export function Band({
  children,
  class: extra,
  bare,
}: {
  children: ComponentChildren;
  class?: string;
  /** Fills the column edge to edge, with no inset or vertical rhythm of its own. */
  bare?: boolean;
}) {
  return (
    <section class="lp-band relative lg:px-stage">
      <div class={cn('lp-rails relative', FRAME_CLS, !bare && [GUTTER_CLS, 'py-band lg:py-stage'], extra)}>
        {children}
      </div>
    </section>
  );
}
