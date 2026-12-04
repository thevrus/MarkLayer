import { pxTarget } from '../px-path';
import { escapeForScript } from './script-text';

/** Wraps `fetch` and XHR around `_pw`, which answers the address to use instead or null. */
const WRAP = `var F=window.fetch;window.fetch=function(i,o){var s=typeof i==="string"?i:i instanceof Request?i.url:String(i);var p=_pw(s);if(p)i=typeof i==="string"?p:new Request(p,i);return F.call(this,i,o)};var O=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(){var p=_pw(String(arguments[1]));if(p)arguments[1]=p;return O.apply(this,arguments)}`;

/**
 * Wraps a script's `img.src = …` around `_pi`. Markup images are rewritten on the server; one a script
 * loads (a WebGL texture) would resolve against `<base>` to the target origin and taint any canvas it is drawn into.
 */
const WRAP_IMG = `var P=window.HTMLImageElement&&window.HTMLImageElement.prototype,D=P&&Object.getOwnPropertyDescriptor(P,"src");if(D&&D.set)Object.defineProperty(P,"src",{configurable:true,enumerable:D.enumerable,get:D.get,set:function(v){var s=String(v);D.set.call(this,(s&&_pi(s))||v)}})`;

/**
 * Sends the page's own fetch and XHR calls through `/px`. A same-origin call is the page's, never ours, unless already
 * rewritten. Script-set images go through only when they are the target's own, the rule markup images follow.
 */
export const fetchShimScript = ({ selfOrigin, baseUrl }: { selfOrigin: string; baseUrl: URL }): string =>
  `<script>(function(){var H="${selfOrigin}";var B="${escapeForScript(baseUrl.origin)}";var T="${escapeForScript(pxTarget(baseUrl))}";var S="${baseUrl.protocol === 'http:' ? 'http/' : ''}";function _pw(s){try{var u=new URL(s,location.href);if(/^https?:$/.test(u.protocol)){if(u.origin!==location.origin)return H+"/px/"+(u.protocol==="http:"?S:"")+u.host+u.pathname+u.search;if(u.pathname!=="/"&&!/^\\/px(\\/|$)/.test(u.pathname))return H+"/px/"+T+u.pathname+u.search}}catch(e){}return null}function _pi(s){try{var u=new URL(s,document.baseURI);if(u.origin===B)return H+"/px/"+T+u.pathname+u.search}catch(e){}return null}${WRAP};${WRAP_IMG}})()</script>`;

/**
 * An uploaded page's root-relative fetch, XHR and script-set image calls, moved under `root` (`/h/<id>`): the zip's
 * root, not the app's. A `blob:` URL carries our origin too, so the scheme is checked first.
 */
export const hostedFetchShimScript = ({ root }: { root: string }): string =>
  `<script>(function(){var R="${escapeForScript(root)}";function _pw(s){try{var u=new URL(s,document.baseURI);if(/^https?:$/.test(u.protocol)&&u.origin===location.origin&&u.pathname.indexOf(R+"/")!==0)return R+u.pathname+u.search}catch(e){}return null}var _pi=_pw;${WRAP};${WRAP_IMG}})()</script>`;
