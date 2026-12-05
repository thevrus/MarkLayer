import { pxTarget } from '../px-path';
import { escapeForScript } from './script-text';

/** Wraps `fetch` and XHR around `_pw`, which answers the address to use instead or null. */
const WRAP = `var F=window.fetch;window.fetch=function(i,o){var s=typeof i==="string"?i:i instanceof Request?i.url:String(i);var p=_pw(s);if(p)i=typeof i==="string"?p:new Request(p,i);return F.call(this,i,o)};var O=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(){var p=_pw(String(arguments[1]));if(p)arguments[1]=p;return O.apply(this,arguments)}`;

/**
 * Routes image URLs a script sets (`src`/`srcset`, by property or `setAttribute`) through `_pi`. Markup images are
 * rewritten on the server; a script's would resolve against `<base>` to the target origin and taint any canvas
 * (a WebGL texture) it is drawn into. `srcset` splits on commas, as the server's rewrite does.
 */
const WRAP_IMG = `var _I=window.HTMLImageElement,_S=window.HTMLSourceElement;function _ru(n,v){var s=String(v);if(!s)return v;if(n!=="srcset")return _pi(s)||v;return s.split(",").map(function(e){var t=e.trim(),i=t.search(/\\s/),u=i<0?t:t.slice(0,i);return(_pi(u)||u)+(i<0?"":t.slice(i))}).join(", ")}function _is(el,n){return n==="srcset"?(_I&&el instanceof _I)||(_S&&el instanceof _S):n==="src"&&_I&&el instanceof _I}function _wp(C,n){var P=C&&C.prototype,D=P&&Object.getOwnPropertyDescriptor(P,n);if(D&&D.set)Object.defineProperty(P,n,{configurable:true,enumerable:D.enumerable,get:D.get,set:function(v){D.set.call(this,_ru(n,v))}})}_wp(_I,"src");_wp(_I,"srcset");_wp(_S,"srcset");var _E=window.Element&&window.Element.prototype,_A=_E&&_E.setAttribute;if(_A)_E.setAttribute=function(n,v){var k=typeof n==="string"?n.toLowerCase():n;return _A.call(this,n,_is(this,k)?_ru(k,v):v)}`;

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
