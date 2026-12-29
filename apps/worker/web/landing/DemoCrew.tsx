import { ThreadHeader, ThreadReplies } from '@ext/components/ThreadCard';
import { AgentMark } from '@ext/lib/agents';
import { geist } from '@ext/lib/geist';
import { glass } from '@ext/lib/glass';
import { prefersReducedMotion } from '@ext/lib/media';
import { hexToRgba } from '@ext/lib/renderer';
import { STATUS_STYLES } from '@ext/lib/status-ui';
import type { CommentOp } from '@ext/lib/types';
import { agentColor } from '@marklayer/types/agents';
import type { Point, SelectionRect } from '@marklayer/types/ops';
import { cn } from '@marklayer/ui/cn';
import { type ReadonlySignal, type Signal, useSignal, useSignalEffect } from '@preact/signals';
import { Check, Loader2 } from 'lucide-preact';
import type { RefObject } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { CursorArrow } from '../CursorArrow';
import { CursorChat, CursorLabel } from '../CursorLabel';
import { motionPaused } from './landing-state';
import { mergeLines } from './mergeLines';
import { timerScope } from './timerScope';

const MAYA = { name: 'Maya', color: '#ce2c31', authorId: 'demo-maya' };
const LEO = { name: 'Leo', color: '#047857', authorId: 'demo-leo' };
/** Named and assigned alike, which is how the thread knows an agent's own reply. */
const CLAUDE = { name: 'Claude', color: agentColor('claude'), assignedAgent: 'Claude' };

const CHAT = 'do we need this line?';
const COMMENT = 'Can we cut this sentence? The lead reads fine without it.';
const LEO_REPLY = 'Yes, the first sentence covers it. Claude, take it out?';
const CLAUDE_REPLY = 'Took it out in the draft. The rest of the lead is unchanged.';

/** The story's beats, in order. The scene renders from the current one. */
const STEP = { idle: 0, mark: 1, comment: 2, reply: 3, fixing: 4, resolved: 5 } as const;

/** Where the arrow's tip sits inside its 36px box, so a hand points with the tip and not the corner. */
const TIP = 5;
const PIN_RADIUS = 14;
/** The finished thread and the room's toolbar under it: the card starts high enough to clear both. */
const CARD_REACH = 370;
/** The window width the card is drawn full size for; a narrower one shrinks it with the page, as far as it stays legible. */
const FULL_WIDTH = 1000;
const MIN_CARD_SCALE = 0.72;
/** Where the two wait, as shares of the window, while there is nothing to review. */
const REST = { maya: { x: 0.77, y: 0.3 }, leo: { x: 0.3, y: 0.7 } };

const SWEEP_MS_PER_PX = 1.7;
const sweepMs = (line: SelectionRect) => Math.max(260, line.width * SWEEP_MS_PER_PX);

function replyOp({
  who,
  text,
  ts,
}: {
  who: { name: string; color: string; authorId?: string; assignedAgent?: string };
  text: string;
  ts: number;
}): CommentOp {
  const { name, ...rest } = who;
  return { id: `demo-${name}`, tool: 'comment', num: 0, text, x: 0, y: 0, ts, lineWidth: 2, author: name, ...rest };
}

interface PeerProps {
  name: string;
  color: string;
  /** A chat line mid-typing replaces the name, as a real cursor's does. */
  chat?: string;
  elRef: RefObject<HTMLDivElement | null>;
}

/** A teammate in the room: the product's own cursor and tag, moved by `glide` through its transform. */
function Peer({ name, color, chat, elRef }: PeerProps) {
  return (
    <div ref={elRef} class="absolute top-0 left-0 z-2">
      <CursorArrow color={color} />
      <div class="absolute left-[26px] top-[30px]">
        <CursorLabel color={color}>{chat ? <CursorChat text={chat} /> : name}</CursorLabel>
      </div>
    </div>
  );
}

const badgeCls =
  'absolute grid size-4 place-items-center rounded-full [box-shadow:0_0_0_1.5px_var(--ds-background-100)]';

/** The pin as `CommentPinCard` draws it: the author's colour throughout, the status on a corner badge. */
function Pin({ step, at }: { step: number; at: Point }) {
  const status = step >= STEP.resolved ? 'resolved' : step === STEP.fixing ? 'in_progress' : null;
  return (
    <div
      class="lp-crew-in absolute z-1 grid size-7 place-items-center rounded-full text-meta font-semibold text-white shadow-[0_0_0_2px_var(--ds-background-100),0_1px_2px_oklch(0_0_0/0.25)]"
      style={{ left: at.x - PIN_RADIUS, top: at.y - PIN_RADIUS, background: MAYA.color }}
    >
      1
      {status && (
        <span class={cn(badgeCls, '-right-1 -bottom-1')} style={{ background: STATUS_STYLES[status].bg }}>
          {status === 'resolved' ? (
            <Check size={9} strokeWidth={2.5} />
          ) : (
            <Loader2 size={9} strokeWidth={2.75} class="animate-spin" />
          )}
        </span>
      )}
      {(step === STEP.reply || step === STEP.fixing) && (
        <span
          class={cn(badgeCls, '-top-2 -right-2 bg-(--ds-background-100) text-micro font-medium text-(--ds-gray-1000)')}
        >
          1
        </span>
      )}
    </div>
  );
}

interface Times {
  comment: number;
  reply: number;
  resolved: number;
}

/** The open thread, from the parts the product's own card is assembled from. */
function Thread({ step, at, scale, times }: { step: number; at: Point; scale: number; times: Times }) {
  const closed = step >= STEP.resolved;
  const replies = [
    ...(step >= STEP.reply ? [replyOp({ who: LEO, text: LEO_REPLY, ts: times.reply })] : []),
    ...(closed ? [replyOp({ who: CLAUDE, text: CLAUDE_REPLY, ts: times.resolved })] : []),
  ];
  return (
    <div
      class={cn(
        'lp-thread lp-crew-in absolute z-1 w-[300px] origin-top-left overflow-hidden rounded-xl bg-(--ds-background-100)',
        glass.font,
      )}
      style={{ left: at.x, top: at.y, scale: String(scale) }}
    >
      <ThreadHeader
        uid={MAYA.authorId}
        agent={undefined}
        color={MAYA.color}
        author={MAYA.name}
        ts={times.comment}
        priority={undefined}
      />
      {step >= STEP.fixing && (
        <div class="flex items-center gap-bond px-panel pb-item text-meta font-medium text-(--ds-gray-900)">
          {closed ? (
            <AgentMark id="claude" size={11} />
          ) : (
            <Loader2
              size={10}
              strokeWidth={2.75}
              class="animate-spin"
              style={{ color: STATUS_STYLES.in_progress.color }}
            />
          )}
          Claude
        </div>
      )}
      <div class={cn(geist.divider, 'mx-panel')} />
      <p
        class={cn(
          'm-0 px-panel py-group text-ui leading-body text-(--ds-gray-1000) transition-opacity duration-ml-slow',
          closed && 'line-through opacity-55',
        )}
      >
        {COMMENT}
      </p>
      <ThreadReplies replies={replies} resolveUrl={(id) => id} />
    </div>
  );
}

/** Types `text` into `into` with a person's uneven cadence: a beat at each space. */
async function typeInto({
  text,
  into,
  wait,
}: {
  text: string;
  into: Signal<string>;
  wait: (ms: number) => Promise<void>;
}) {
  for (let i = 1; i <= text.length; i++) {
    await wait(40 + Math.random() * 60 + (text[i - 1] === ' ' ? 80 : 0));
    into.value = text.slice(0, i);
  }
}

/** One person's mouse: where it points now, and the element that shows it. */
interface Hand {
  el: RefObject<HTMLDivElement | null>;
  at: Point;
}

const place = ({ x, y }: Point) => `translate(${x - TIP}px, ${y - TIP}px)`;

function put({ hand, to }: { hand: Hand; to: Point }) {
  hand.at = to;
  if (hand.el.current) hand.el.current.style.transform = place(to);
}

/** Moves a hand the way an arm does: slow off the mark, slow to land, along a slight arc. Returns how long it takes. */
function glide({ hand, to }: { hand: Hand; to: Point }): number {
  const from = hand.at;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const ms = Math.min(1200, 260 + Math.hypot(dx, dy) * 1.6);
  const bow = (Math.random() - 0.5) * 0.3;
  const frames = Array.from({ length: 17 }, (_, i) => {
    const t = i / 16;
    const eased = t ** 3 * (10 - 15 * t + 6 * t * t);
    const arc = Math.sin(Math.PI * eased) * bow;
    return { transform: place({ x: from.x + dx * eased - dy * arc, y: from.y + dy * eased + dx * arc }) };
  });
  put({ hand, to });
  hand.el.current?.animate(frames, { duration: ms });
  return ms;
}

/** Drags a hand along one line of text at the steady pace of the highlight behind it. */
function drag({ hand, line }: { hand: Hand; line: SelectionRect }): number {
  const y = line.y + line.height / 2;
  const from = { x: line.x, y };
  const to = { x: line.x + line.width, y };
  const ms = sweepMs(line);
  put({ hand, to });
  hand.el.current?.animate([{ transform: place(from) }, { transform: place(to) }], { duration: ms });
  return ms;
}

/**
 * Two people and an agent working through one comment on the live board, on a loop: Maya
 * highlights a sentence and pins a question to it, Leo answers, Claude takes it from there.
 * It stands on the article's own words (`quote`, their line boxes in this layer's px) and sits out
 * without them, so it never plays over a page that is not there. Decoration over a live iframe,
 * so none of it takes the pointer; with reduced motion it rests on the finished thread.
 */
export function DemoCrew({ quote }: { quote: ReadonlySignal<SelectionRect[]> }) {
  const layer = useRef<HTMLDivElement>(null);
  const mayaEl = useRef<HTMLDivElement>(null);
  const leoEl = useRef<HTMLDivElement>(null);
  const hands = useRef({
    maya: { el: mayaEl, at: { x: 0, y: 0 } },
    leo: { el: leoEl, at: { x: 0, y: 0 } },
  }).current;
  const calm = prefersReducedMotion();
  const paused = motionPaused.value;
  const step = useSignal<number>(calm ? STEP.resolved : STEP.idle);
  const times = useSignal<Times>({ comment: Date.now(), reply: Date.now(), resolved: Date.now() });
  const chat = useSignal('');
  const leaving = useSignal(false);
  /** Lines of the sentence Maya's highlight has reached. */
  const marked = useSignal(calm ? Number.POSITIVE_INFINITY : 0);

  const rest = (who: keyof typeof REST): Point => ({
    x: REST[who].x * (layer.current?.clientWidth ?? 0),
    y: REST[who].y * (layer.current?.clientHeight ?? 0),
  });

  // Nobody moves under reduced motion, so they stand clear of the thread from the start.
  useSignalEffect(() => {
    quote.value;
    if (!calm && hands.maya.at.x) return;
    put({ hand: hands.maya, to: rest('maya') });
    put({ hand: hands.leo, to: rest('leo') });
  });

  useEffect(() => {
    const el = layer.current;
    // Paused, the scene holds where it stood; playing again starts the story over.
    if (calm || paused || !el) return;
    step.value = STEP.idle;
    marked.value = 0;
    chat.value = '';
    leaving.value = false;
    const { wait, clear } = timerScope();
    const { maya, leo } = hands;
    // Plays only once half the window shows, so the story never runs below the fold.
    let inView = false;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e) inView = e.intersectionRatio >= 0.5;
      },
      { threshold: 0.5 },
    );
    io.observe(el);

    const near = ({ x, y }: Point, reach: number): Point => ({
      x: x + (Math.random() - 0.5) * 2 * reach,
      y: y + (Math.random() - 0.5) * reach,
    });
    /** A hand at rest is still, and now and then shifts. */
    const linger = async ({ hand, ms, reach = 14 }: { hand: Hand; ms: number; reach?: number }) => {
      const home = hand.at;
      let left = ms;
      while (left > 0) {
        const pause = Math.min(left, 900 + Math.random() * 1600);
        await wait(pause);
        left -= pause;
        if (left > 700) left -= glide({ hand, to: near(home, reach) });
      }
    };

    const review = async (lines: SelectionRect[]) => {
      const [first] = lines;
      const last = lines.at(-1);
      if (!first || !last) return;
      const lineH = first.height;

      const typing = typeInto({ text: CHAT, into: chat, wait });
      await wait(500);
      await wait(glide({ hand: maya, to: { x: first.x, y: first.y + lineH / 2 } }));
      await typing;
      await wait(700);
      chat.value = '';
      step.value = STEP.mark;
      for (const line of lines) {
        if (line !== first) await wait(glide({ hand: maya, to: { x: line.x, y: line.y + line.height / 2 } }));
        marked.value++;
        await wait(drag({ hand: maya, line }));
      }
      // Her comment lands whole when she sends it, as it does for everyone else in a room;
      // Leo has seen the highlight and comes over to read it in the meantime.
      await wait(500);
      glide({ hand: leo, to: { x: last.x + last.width * 0.35, y: last.y + lineH * 2.2 } });
      await linger({ hand: maya, ms: 1500, reach: 5 });
      times.value = { ...times.peek(), comment: Date.now() };
      step.value = STEP.comment;
      await wait(500);
      glide({ hand: maya, to: { x: first.x + first.width * 0.82, y: first.y - lineH * 2.5 } });
      await linger({ hand: leo, ms: 3200 });
      times.value = { ...times.peek(), reply: Date.now() };
      step.value = STEP.reply;
      await linger({ hand: maya, ms: 2000 });
      step.value = STEP.fixing;
      await linger({ hand: leo, ms: 3200 });
      times.value = { ...times.peek(), resolved: Date.now() };
      step.value = STEP.resolved;
      await Promise.all([linger({ hand: maya, ms: 6000 }), linger({ hand: leo, ms: 6000 })]);
      // The marks fade before the reset, so the loop ends on the board clearing rather than a cut.
      leaving.value = true;
      await wait(400);
      step.value = STEP.idle;
      marked.value = 0;
      leaving.value = false;
      glide({ hand: leo, to: near(rest('leo'), 30) });
      await wait(glide({ hand: maya, to: near(rest('maya'), 30) }));
    };

    const play = async () => {
      for (;;) {
        await wait(1200);
        if (!inView || document.visibilityState !== 'visible') continue;
        const lines = mergeLines(quote.peek());
        if (lines.length) await review(lines);
        else if (Math.random() < 0.4) {
          const who = Math.random() < 0.5 ? 'maya' : 'leo';
          await wait(glide({ hand: hands[who], to: near(rest(who), 50) }));
        }
      }
    };
    play();
    return () => {
      clear();
      io.disconnect();
    };
  }, [paused]);

  const s = step.value;
  const lines = mergeLines(quote.value);
  const last = lines.at(-1);
  const pin = last && { x: last.x + last.width + PIN_RADIUS + 6, y: last.y + last.height / 2 };
  const cardScale = Math.max(MIN_CARD_SCALE, Math.min(1, (layer.current?.clientWidth ?? FULL_WIDTH) / FULL_WIDTH));
  // Level with the sentence's last line, so the line above it stays readable beside the card.
  const card = last &&
    pin && {
      x: pin.x + PIN_RADIUS + 8,
      y: Math.max(8, Math.min(last.y, (layer.current?.clientHeight ?? 0) - CARD_REACH * cardScale)),
    };

  return (
    <div
      ref={layer}
      class="pointer-events-none absolute inset-0 hidden overflow-hidden sm:block"
      aria-hidden="true"
      // The thread's parts are the real ones, buttons included; none of them may take focus here.
      inert
    >
      <div class={cn('absolute inset-0 transition-opacity duration-ml-slow', leaving.value && 'opacity-0')}>
        {s >= STEP.mark &&
          lines.slice(0, marked.value).map((line, i) => (
            <div
              key={i}
              class="lp-crew-sweep absolute rounded-[2px]"
              style={{
                left: line.x,
                top: line.y,
                width: line.width,
                height: line.height,
                background: hexToRgba(MAYA.color, 0.25),
                animationDuration: `${sweepMs(line)}ms`,
              }}
            />
          ))}
        {s >= STEP.comment && pin && <Pin step={s} at={pin} />}
        {s >= STEP.comment && card && <Thread step={s} at={card} scale={cardScale} times={times.value} />}
      </div>
      <Peer {...MAYA} chat={chat.value} elRef={mayaEl} />
      <Peer {...LEO} elRef={leoEl} />
    </div>
  );
}
