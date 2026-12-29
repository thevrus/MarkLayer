import { FRAME_MESSAGE } from '../../../shared/frame-protocol';
import { escapeForScript } from './script-text';

/** Hops one tab may make by script inside `WINDOW_MS` before the page is taken to be bouncing. */
export const MAX_HOPS = 4;
const WINDOW_MS = 10_000;

/**
 * Keeps a page's own `location = …` inside the proxy; the target's address loaded directly would refuse the frame.
 * After a click or key it is handed to the viewer like a link. On load it is followed in place, as an HTTP
 * redirect is, so a share stays one page. Browsers without the Navigation API keep the old behaviour.
 */
export const redirectGuardScript = ({ selfOrigin, baseUrl }: { selfOrigin: string; baseUrl: URL }): string =>
  `<script>(function(){var N=window.navigation,H="${selfOrigin}",B="${escapeForScript(baseUrl.origin)}",K="ml-hops";if(!N||!N.addEventListener)return;function hop(){try{var now=Date.now(),a=JSON.parse(sessionStorage.getItem(K)||"[]").filter(function(t){return now-t<${WINDOW_MS}});if(a.length>=${MAX_HOPS})return false;a.push(now);sessionStorage.setItem(K,JSON.stringify(a))}catch(e){}return true}N.addEventListener("navigate",function(e){var d=e.destination;if(!e.cancelable||d.sameDocument||e.hashChange||e.formData||e.downloadRequest!=null||e.navigationType==="reload"||e.navigationType==="traverse")return;var u;try{u=new URL(d.url)}catch(x){return}if(!/^https?:$/.test(u.protocol))return;var self=u.origin===H;if(self&&/^\\/(proxy|doc|doc\\.html|px\\/.*|h\\/.*)$/.test(u.pathname))return;var to=(self?B:u.origin)+u.pathname+u.search;e.preventDefault();if(to===B+location.pathname+location.search)return;var act=navigator.userActivation;if(act&&act.isActive){window.parent.postMessage({type:"${FRAME_MESSAGE.navigate}",url:to+u.hash},H);return}if(hop())setTimeout(function(){location.replace(H+"/proxy?url="+encodeURIComponent(to+u.hash))})})})();</script>`;
