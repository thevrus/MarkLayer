/**
 * Turns off password fields and the forms that hold them. A sign-in page served from our origin
 * is what Safe Browsing flags as phishing, and a flag takes down every share link with it.
 * Annotating the page still works; only typing into or submitting the password does not.
 */
const NOTICE =
  'Signing in is turned off on pages opened through MarkLayer. To use your account here, open the page with the MarkLayer extension.';

const NOTICE_STYLE = [
  'all:initial',
  'position:fixed',
  'left:50%',
  'bottom:16px',
  'transform:translateX(-50%)',
  'z-index:2147483647',
  'box-sizing:border-box',
  'width:max-content',
  'max-width:min(460px,calc(100vw - 32px))',
  'padding:10px 14px',
  'border-radius:8px',
  'background:#22201d',
  'color:#f2efe9',
  'font:400 13px/1.45 system-ui,-apple-system,sans-serif',
  'box-shadow:0 1px 3px rgba(34,32,29,.35)',
].join(';');

export const signInGuardScript = (): string =>
  `<script>(function(){var bar,timer;function note(){if(!bar){bar=document.createElement("div");bar.setAttribute("role","status");bar.style.cssText="${NOTICE_STYLE}";bar.textContent="${NOTICE}"}if(!bar.isConnected)document.documentElement.appendChild(bar);clearTimeout(timer);timer=setTimeout(function(){bar.remove()},6000)}function isPw(el){return!!el&&el.tagName==="INPUT"&&String(el.type).toLowerCase()==="password"}document.addEventListener("focusin",function(e){var t=e.composedPath?e.composedPath()[0]:e.target;if(isPw(t)){t.blur();note()}},true);document.addEventListener("submit",function(e){var f=e.target;if(f&&f.querySelector&&f.querySelector('input[type="password" i]')){e.preventDefault();e.stopImmediatePropagation();note()}},true)})();</script>`;
