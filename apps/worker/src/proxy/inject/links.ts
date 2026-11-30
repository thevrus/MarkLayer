import { FRAME_MESSAGE } from '../../../shared/frame-protocol';

/**
 * Hands link clicks to the viewer, which navigates to the real target rather than a proxied one.
 * A `#` link is read from the attribute and scrolled to here: the injected `<base>` resolves it
 * against another document, so following it would leave the page.
 */
export const linksScript = ({ selfOrigin }: { selfOrigin: string }): string =>
  `<script>(function(){document.addEventListener("click",function(e){var a=e.target.closest?e.target.closest("a"):null;if(!a)return;var r=a.getAttribute("href")||"";if(r.charAt(0)==="#"){e.preventDefault();var n=decodeURIComponent(r.slice(1)),t=n?document.getElementById(n)||document.getElementsByName(n)[0]:document.body;t&&t.scrollIntoView();return}var h=a.href;if(!h||h.indexOf("javascript:")===0)return;e.preventDefault();e.stopPropagation();window.parent.postMessage({type:"${FRAME_MESSAGE.navigate}",url:h},"${selfOrigin}")},true)})();</script>`;
