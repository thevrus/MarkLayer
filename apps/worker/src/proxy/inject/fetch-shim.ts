import { pxTarget } from '../px-path';
import { escapeForScript } from './script-text';

/** Wraps `fetch` and XHR around `_pw`, which answers the address to use instead or null. */
const WRAP = `var F=window.fetch;window.fetch=function(i,o){var s=typeof i==="string"?i:i instanceof Request?i.url:String(i);var p=_pw(s);if(p)i=typeof i==="string"?p:new Request(p,i);return F.call(this,i,o)};var O=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(){var p=_pw(String(arguments[1]));if(p)arguments[1]=p;return O.apply(this,arguments)}`;

/** Sends the page's own fetch and XHR calls through `/px`. A same-origin call is the page's, never ours, unless already rewritten. */
export const fetchShimScript = ({ selfOrigin, baseUrl }: { selfOrigin: string; baseUrl: URL }): string =>
  `<script>(function(){var H="${selfOrigin}";var T="${escapeForScript(pxTarget(baseUrl))}";var S="${baseUrl.protocol === 'http:' ? 'http/' : ''}";function _pw(s){try{var u=new URL(s,location.href);if(/^https?:$/.test(u.protocol)){if(u.origin!==location.origin)return H+"/px/"+(u.protocol==="http:"?S:"")+u.host+u.pathname+u.search;if(u.pathname!=="/"&&!/^\\/px(\\/|$)/.test(u.pathname))return H+"/px/"+T+u.pathname+u.search}}catch(e){}return null}${WRAP}})()</script>`;

/** An uploaded page's root-relative fetch and XHR calls, moved under `root` (`/h/<id>`): the zip's root, not the app's. */
export const hostedFetchShimScript = ({ root }: { root: string }): string =>
  `<script>(function(){var R="${escapeForScript(root)}";function _pw(s){try{var u=new URL(s,document.baseURI);if(u.origin===location.origin&&u.pathname.indexOf(R+"/")!==0)return R+u.pathname+u.search}catch(e){}return null}${WRAP}})()</script>`;
