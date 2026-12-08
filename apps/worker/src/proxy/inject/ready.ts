import { FRAME_MESSAGE } from '../../../shared/frame-protocol';
import { escapeForScript } from './script-text';

/**
 * Tells the viewer the proxy's scripts ran, so it can wait on a message rather than a timer, and which
 * page that was: a script's `location` or a form moves the frame without the click the links script routes.
 */
export const readyScript = ({ selfOrigin, url }: { selfOrigin: string; url: string }): string =>
  `<script>window.parent.postMessage({type:"${FRAME_MESSAGE.ready}",url:"${escapeForScript(url)}"},"${selfOrigin}")</script>`;
