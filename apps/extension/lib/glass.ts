/**
 * What is left of the liquid-glass system after the Geist migration: the Base UI
 * menu row recipes and the font stack.
 * Opaque panels and bars come from `geist` instead.
 */

/** A box that follows the pointer: position and size glide on the track step. */
export const TRACK_BOX_TRANSITION =
  'left var(--transition-duration-ml-track) ease, top var(--transition-duration-ml-track) ease, width var(--transition-duration-ml-track) ease, height var(--transition-duration-ml-track) ease';

export const glass = {
  /** Base UI `Menu.Popup` shell — the context menu and the triage dropdowns share it. */
  menuPopup: `py-item select-none outline-none origin-(--transform-origin)
    transition-[opacity,scale] duration-ml-fast ease-ml-spring
    data-starting-style:opacity-0 data-starting-style:scale-95
    data-ending-style:opacity-0 data-ending-style:scale-95`,

  /** Interactive menu row: the part every row shares, whatever its colour. */
  menuItem: 'outline-none cursor-pointer transition-[background-color,color] duration-ml-fast',

  /** The default (non-danger) menu row colours and highlight states. */
  menuItemHighlight: 'text-(--ds-gray-1000) hover:bg-(--ds-gray-alpha-100) data-highlighted:bg-(--ds-gray-alpha-100)',

  font: "font-[-apple-system,BlinkMacSystemFont,'SF_Pro_Display','Geist',system-ui,sans-serif]",
} as const;
