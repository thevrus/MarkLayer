import { MARKLAYER_MARKER, MARKLAYER_MARKER_VALUE, MARKLAYER_WINDOW_MARKER } from '../../../shared/frame-protocol';
import { escapeForScript } from './script-text';

const MARK = `document.documentElement.dataset.${MARKLAYER_MARKER}="${MARKLAYER_MARKER_VALUE}";window.${MARKLAYER_WINDOW_MARKER}="${MARKLAYER_MARKER_VALUE}";`;
const NO_SERVICE_WORKER =
  'navigator.serviceWorker&&(navigator.serviceWorker.register=function(){return Promise.resolve()});';

/** Marks the document as ours, restores the target's own path, and keeps the page's service worker from installing here. */
export const stampScript = ({ origPath }: { origPath: string }): string =>
  `<script>${MARK}history.replaceState(null,"","${escapeForScript(origPath)}");${NO_SERVICE_WORKER}</script>`;

/** The same for an uploaded page, which is already at its own path. */
export const hostedStampScript = `<script>${MARK}${NO_SERVICE_WORKER}</script>`;
