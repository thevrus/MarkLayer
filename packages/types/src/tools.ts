/**
 * The annotation tools as data: what each is called, the keys that arm it and the
 * toolbar group it sits in. Here rather than in the extension so the marketing site
 * renders its feature table from the same list the toolbar does.
 *
 * Key order is toolbar order. `shortcuts` are tinykeys patterns, aligned with Figma so
 * the muscle memory transfers, and the first is the one a tooltip shows; a tool listing
 * two is deliberate parity, not a leftover.
 *
 * `hint` is the dwell line under a toolbar tooltip, for tools whose name doesn't explain
 * them; `aliases` are palette search words. Neither is marketing copy: the features page
 * keeps its own sentences, and a sentence in palette keywords would match half the tools.
 */
const TOOL_CATALOG_ROWS = {
  navigate: { label: 'Move', shortcuts: ['KeyV'], aliases: 'pan scroll through' },
  comment: {
    label: 'Comment',
    shortcuts: ['KeyC'],
    hint: 'Pin a threaded note anywhere on the page',
    aliases: 'note pin thread feedback',
  },
  pen: { label: 'Pen', shortcuts: ['KeyP'], group: 'draw', aliases: 'draw sketch freehand' },
  highlight: { label: 'Highlight', shortcuts: ['Shift+KeyH'], group: 'draw', aliases: 'marker translucent' },
  line: { label: 'Line', shortcuts: ['KeyL'], group: 'shapes', aliases: 'straight segment' },
  arrow: { label: 'Arrow', shortcuts: ['KeyA', 'Shift+KeyL'], group: 'shapes', aliases: 'pointer pointing direction' },
  rectangle: { label: 'Rectangle', shortcuts: ['KeyR'], group: 'shapes', aliases: 'box square frame' },
  circle: { label: 'Circle', shortcuts: ['KeyO'], group: 'shapes', aliases: 'ellipse oval round' },
  text: { label: 'Text', shortcuts: ['KeyT'], aliases: 'label type write' },
  selection: {
    label: 'Selection',
    shortcuts: ['KeyS'],
    hint: 'Comment on selected text or propose a rewrite',
    aliases: 'quote rewrite edit wording',
  },
  area: {
    label: 'Area',
    shortcuts: ['KeyG', 'KeyF'],
    hint: 'Attach a note to a drawn region',
    aliases: 'region crop note',
  },
  inspect: {
    label: 'Inspector',
    shortcuts: ['KeyI'],
    hint: 'Capture an element for a coding agent',
    aliases: 'css selector agent snapshot',
  },
  // Figma has no redact; B for black out, a key Figma leaves free.
  redact: {
    label: 'Redact',
    shortcuts: ['KeyB'],
    hint: 'Black out a region in every screenshot',
    aliases: 'blackout censor blur hide private',
  },
  eraser: { label: 'Eraser', shortcuts: ['KeyE'], aliases: 'erase remove strokes' },
  multiInspect: {
    label: 'Multi-select',
    shortcuts: ['KeyX'],
    hint: 'Capture several elements as one agent task',
    aliases: 'css selector agent marquee multiple',
  },
  measure: {
    label: 'Measure',
    shortcuts: ['KeyM'],
    hint: 'Distances and gaps between elements',
    aliases: 'distance gap spacing dimensions',
  },
  guide: {
    label: 'Guide',
    shortcuts: ['KeyU'],
    hint: 'Shared ruler lines for alignment',
    aliases: 'ruler align lines',
  },
} as const satisfies Record<
  string,
  { label: string; shortcuts: readonly string[]; group?: 'draw' | 'shapes'; hint?: string; aliases?: string }
>;

export type Tool = keyof typeof TOOL_CATALOG_ROWS;
export type ToolGroup = 'draw' | 'shapes';

type CatalogRow = {
  label: string;
  shortcuts: readonly string[];
  group?: ToolGroup;
  hint?: string;
  aliases?: string;
};

/** Widened so a reader can ask any tool for its `group`; the rows keep the literal keys `Tool` derives from. */
export const TOOL_CATALOG: Record<Tool, CatalogRow> = TOOL_CATALOG_ROWS;

/** `Shift+KeyH` → `⇧H`, what a person reads on a tooltip or a feature table. */
export const shortcutLabel = (pattern: string): string => pattern.replace('Shift+', '⇧').replace('Key', '');
