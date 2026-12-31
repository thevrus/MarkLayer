/**
 * The sample files behind the landing page's "try a sample" links: one invented event, a night
 * market, as a web page, a PDF, a poster and a film. The mistakes in them are planted; the
 * comments in `shared/samples.ts` point at them, so change the two together.
 */
const NIGHT = '#12332c';
const CHALK = '#f3f1df';
const TOMATO = '#dc4a2d';
const BULB = '#f5c64a';
const LEAF = '#4f8a5b';
const DISPLAY = "font-family:Futura,Impact,'Arial Narrow',sans-serif;font-weight:800;font-stretch:condensed";
const BODY = "font-family:'Avenir Next','Segoe UI',system-ui,sans-serif";

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

/** One market stall, standing on y=0 and drawn upwards from its left edge. */
function stall({ x, stripes, color, goods }: { x: number; stripes: number; color: string; goods: string[] }): string {
  const s = 30;
  const w = stripes * s;
  const awning = range(stripes)
    .map((i) => {
      const fill = i % 2 === 0 ? color : CHALK;
      return `<path d="M${i * s} -230h${s}v66a${s / 2} ${s / 2} 0 0 1 -${s} 0z" fill="${fill}"/>`;
    })
    .join('');
  const count = Math.floor((w - 20) / 26);
  const pile = range(count * 2 - 1)
    .map((i) => {
      const upper = i >= count;
      const cx = (w - count * 26) / 2 + 13 + (upper ? (i - count) * 26 + 13 : i * 26);
      return `<circle cx="${cx}" cy="${upper ? -103 : -81}" r="12" fill="${goods[i % goods.length]}"/>`;
    })
    .join('');
  return `<g transform="translate(${x} 0)">
    <path d="M12 -170V0M${w - 12} -170V0" stroke="${CHALK}" stroke-width="6"/>
    ${pile}<rect x="0" y="-70" width="${w}" height="70" rx="4" fill="${color}"/>
    <rect x="0" y="-70" width="${w}" height="12" rx="4" fill="${CHALK}"/>${awning}</g>`;
}

const STALLS = [
  { stripes: 9, color: TOMATO, goods: [BULB, '#ef8a3c'] },
  { stripes: 7, color: LEAF, goods: [TOMATO] },
  { stripes: 11, color: '#d99a26', goods: [LEAF, '#86b06a', TOMATO] },
  { stripes: 7, color: TOMATO, goods: [CHALK, BULB] },
  { stripes: 9, color: LEAF, goods: ['#ef8a3c', TOMATO] },
];

/** The row of stalls, 1410 wide on y=0. `rise` lifts each one in turn, for the film. */
function street(rise: (i: number) => number = () => 0): string {
  let x = 0;
  return STALLS.map((s, i) => {
    const at = x;
    x += s.stripes * 30 + 30;
    return `<g transform="translate(0 ${rise(i)})">${stall({ x: at, ...s })}</g>`;
  }).join('');
}

/** Bulbs on a sagging wire across `w`. `lit` is how many are on. */
function bulbs({ w, sag, n, lit = n }: { w: number; sag: number; n: number; lit?: number }): string {
  const dots = range(n).map((i) => {
    const t = (i + 0.5) / n;
    return `<circle cx="${t * w}" cy="${4 * sag * t * (1 - t) + 11}" r="9" fill="${i < lit ? BULB : '#31574d'}"/>`;
  });
  return `<path d="M0 0Q${w / 2} ${sag * 2} ${w} 0" fill="none" stroke="#54776c" stroke-width="3"/>${dots.join('')}`;
}

const doc = ({ css, body }: { css: string; body: string }) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Harbour Lane Night Market</title><style>*{box-sizing:border-box;margin:0}${css}</style></head><body>${body}</body></html>
`;

export const poster = doc({
  css: `body{width:1600px;height:1000px;background:${NIGHT};color:${CHALK};${BODY};position:relative;overflow:hidden}
    h1{${DISPLAY};font-size:270px;line-height:.92;position:absolute;left:90px;top:120px}
    .when{position:absolute;right:90px;top:150px;width:360px;font-size:34px;line-height:1.35;font-weight:500}
    .when b{${DISPLAY};display:block;font-size:76px;line-height:1.02;color:${BULB};margin-bottom:20px}
    .small{position:absolute;right:90px;top:520px;width:360px;font-size:15px;color:#4d7368}
    svg{position:absolute;left:0;top:0}`,
  body: `<svg width="1600" height="1000">${bulbs({ w: 1600, sag: 60, n: 22 })}
    <rect y="960" width="1600" height="40" fill="#0b231e"/><g transform="translate(95 960)">${street()}</g></svg>
    <h1>Night<br>Market</h1><p class="when"><b>Friday<br>11 June</b>6pm till late<br>Harbour Lane, by the old ferry steps</p>
    <p class="small">Free entry. Bring a bag, most stalls take cards.</p>`,
});

export const page = doc({
  css: `body{background:${CHALK};color:${NIGHT};${BODY};font-size:18px;line-height:1.55}
    .hero{background:${NIGHT};color:${CHALK};overflow:hidden}
    .in{max-width:1080px;margin:0 auto;padding:0 32px}
    .hero h1{${DISPLAY};font-size:clamp(64px,12vw,150px);line-height:.95;padding-top:72px}
    .hero p{font-size:22px;max-width:34ch;margin:36px 0 28px}
    a.book{display:inline-block;background:${BULB};color:${NIGHT};font-weight:600;padding:14px 24px;border-radius:6px;text-decoration:none}
    .hero svg{display:block;width:100%;height:auto;margin-top:36px}
    main.in{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:48px;padding-top:72px;padding-bottom:72px}
    h2{${DISPLAY};font-size:36px;line-height:1.05;margin-bottom:12px}
    footer{background:${NIGHT};color:${CHALK};padding:32px 0}`,
  body: `<header class="hero"><div class="in"><h1>Night Market</h1>
    <p id="when">Friday 11 June, 6pm till late. Forty stalls along Harbour Lane, by the old ferry steps.</p>
    <a class="book" id="book" href="#stalls">Click here</a></div>
    <svg viewBox="0 0 1600 300" aria-hidden="true"><g transform="translate(95 300)">${street()}</g></svg></header>
    <main class="in" id="stalls"><section><h2>Eat</h2><p>Grilled mackerel, flatbreads off the iron, and doughnuts until they run out. They run out by nine.</p></section>
    <section><h2>Buy</h2><p>Pots, prints, cut flowers and secondhand tools. Most stalls take cards.</p></section>
    <section><h2>Get here</h2><p>The number 8 bus stops at the ferry steps. The lane is closed to cars from four.</p></section></main>
    <footer><div class="in"><p id="closing">See you on Saturday 12 June.</p></div></footer>`,
});

export const guide = doc({
  css: `@page{size:297mm 210mm;margin:0}body{color:${NIGHT};${BODY};font-size:13.5pt;line-height:1.5}
    section{width:297mm;height:209.5mm;position:relative;overflow:hidden;padding:20mm 22mm;background:${CHALK}}
    section+section{break-before:page}h1,h2{${DISPLAY};line-height:1}h1{font-size:82pt}h2{font-size:40pt;margin-bottom:9mm}
    .cover{background:${NIGHT};color:${CHALK}}.cover p{font-size:17pt;margin-top:10mm;width:140mm}
    .cover svg{position:absolute;left:0;bottom:0;width:100%}
    table{width:100%;border-collapse:collapse;font-size:16pt}td{padding:4mm 0;border-bottom:.4mm solid #c9cdb6}
    td:last-child{text-align:right;font-weight:600}.note{margin-top:9mm;width:170mm}`,
  body: `<section class="cover"><h1>Stallholder<br>guide</h1><p>Harbour Lane Night Market, Friday 11 June. Set up from 3pm, trade from 6pm.</p>
    <svg viewBox="0 0 1600 270"><g transform="translate(95 270)">${street()}</g></svg></section>
    <section><h2>Pitch fees</h2><table><tr><td>2 metre pitch</td><td>£45</td></tr><tr><td>3 metre pitch</td><td>£60</td></tr>
    <tr><td>4 metre pitch</td><td>£75</td></tr><tr><td>Power, any pitch</td><td>£15</td></tr></table>
    <p class="note">For example, a 3 metre pitch with power comes to £70.<br>Pay by 28 May to hold your place. Cancel a week ahead and we refund the lot.</p></section>`,
});

export const FILM = { width: 1280, height: 720, fps: 24, seconds: 9 };

const ease = (t: number) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;

/** The film's frame at `t` seconds: three captions over a street that sets itself up. */
export function filmFrame(t: number): string {
  const [text, from] = t < 3 ? ['Night Market', 0] : t < 6 ? ['Fifty stalls', 3] : ['Friday 11 June', 6];
  const slide = (1 - ease((t - Number(from)) / 0.5)) * 60;
  return doc({
    css: `body{width:1280px;height:720px;background:${NIGHT};color:${CHALK};overflow:hidden;position:relative}
      h1{${DISPLAY};font-size:170px;line-height:1;position:absolute;left:76px;top:150px;transform:translateX(${slide}px);white-space:nowrap}
      svg{position:absolute;left:0;top:0}`,
    body: `<svg width="1280" height="720">${bulbs({ w: 1280, sag: 44, n: 18, lit: Math.floor(t * 9) })}
      <rect y="690" width="1280" height="30" fill="#0b231e"/><g transform="translate(76 690) scale(.8)">${street((i) => (1 - ease((t - 0.3 - i * 0.35) / 0.7)) * 400)}</g>
      <rect y="690" width="1280" height="30" fill="#0b231e"/></svg><h1>${text}</h1>`,
  });
}
