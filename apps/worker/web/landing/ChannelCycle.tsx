import { prefersReducedMotion } from '@ext/lib/media';
import copy from '@site/data/home-copy.json';
import { Mail } from 'lucide-preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { isStill } from './landing-state';

/**
 * The channels a round of website feedback normally gets lost in. The icons are the vendors' own files, from
 * slack.com, Microsoft's Office CDN and whatsapp.com; Teams' only has its empty margin cropped, to match the others.
 */
const CHANNELS: { name: string; icon?: string }[] = [
  // The first word is the headline as it ships prerendered, see home-copy.json. Email is nobody's app,
  // so it takes a plain envelope.
  { name: copy.headlineChannel },
  { name: 'Slack', icon: '/app-slack.svg' },
  { name: 'Teams', icon: '/app-teams.svg' },
  { name: 'WhatsApp', icon: '/app-whatsapp.svg' },
];

const HOLD_MS = 2000;
const OUT_MS = 220;
const IN_MS = 420;
const STAGGER_MS = 24;
const OUT_EASE = 'cubic-bezier(0.4, 0, 1, 1)';
// A mild "back" overshoot standing in for spring physics — WAAPI has no spring
// timing function, and at the scale of one letter's travel a bezier that
// overshoots past 1 and settles reads close enough to one.
const IN_EASE = 'cubic-bezier(0.34, 1.56, 0.64, 1)';
const MAX_CHARS = Math.max(...CHANNELS.map((c) => c.name.length));

const EXIT_FRAMES: Keyframe[] = [
  { transform: 'translateY(0)', opacity: 1 },
  { transform: 'translateY(-0.5em)', opacity: 0 },
];
const ENTER_FRAMES: Keyframe[] = [
  { transform: 'translateY(0.5em)', opacity: 0 },
  { transform: 'translateY(0)', opacity: 1 },
];

/** The word's animated pieces: its icon, then one span per letter. */
function letterEls(container: Element | null): HTMLElement[] {
  return Array.from(container?.children ?? []).filter((c): c is HTMLElement => c instanceof HTMLElement);
}

/**
 * Rolls every letter through `keyframes` on its own STAGGER_MS offset, settling
 * once the last one lands. The directions differ only in `fill`: an exit holds
 * its end state so a letter stays hidden until the word swaps, an entrance
 * holds its start state so a late letter never flashes at rest before its turn.
 */
function rollLetters({
  els,
  keyframes,
  duration,
  easing,
  fill,
}: {
  els: HTMLElement[];
  keyframes: Keyframe[];
  duration: number;
  easing: string;
  fill: FillMode;
}) {
  return Promise.all(
    els.map((el, i) =>
      el.animate(keyframes, { duration, delay: i * STAGGER_MS, easing, fill }).finished.catch(() => {}),
    ),
  );
}

/**
 * Swaps the channel word inside the hero headline on a loop, one letter at a
 * time rather than as a block: each character exits and enters on its own
 * clock, offset by STAGGER_MS, so the word ripples instead of sliding as a
 * single unit.
 *
 * Assistive tech and crawlers get one fixed sentence, the prerendered one: a heading
 * whose name changes every two seconds cannot be read or navigated to.
 *
 * Each word's width is measured once and the slot is sized to the *current*
 * word, gliding between them as they swap. Reserving the widest word instead
 * (a single min-width) left "Slack" floating in a box cut for "WhatsApp", with
 * a visible gulf either side of the short words.
 *
 * The first word is the real headline text, so if the effects never run (or
 * reduced motion is set) this renders exactly the headline that shipped before.
 */
export function ChannelCycle() {
  const wordRef = useRef<HTMLSpanElement>(null);
  const [index, setIndex] = useState(0);
  const [slot, setSlot] = useState<{ widths: number[]; trail: number } | null>(null);
  const mounted = useRef(false);
  const still = isStill();

  useLayoutEffect(() => {
    const el = wordRef.current;
    if (!el) return;
    const cs = getComputedStyle(el);
    const probe = document.createElement('span');
    // Copy the metrics that actually decide advance width. The `font` shorthand
    // is unreliable here because the headline sets tracking separately.
    Object.assign(probe.style, {
      position: 'absolute',
      visibility: 'hidden',
      whiteSpace: 'pre',
      pointerEvents: 'none',
      fontFamily: cs.fontFamily,
      fontSize: cs.fontSize,
      fontWeight: cs.fontWeight,
      fontStyle: cs.fontStyle,
      letterSpacing: cs.letterSpacing,
    });
    el.parentElement?.appendChild(probe);
    // Negative tracking pulls the last letter's advance in but not its ink, so the
    // slot gives that much back on the right, or the wash ends short of the glyph.
    const trail = Math.max(0, -(Number.parseFloat(cs.letterSpacing) || 0));
    const measured = CHANNELS.map((channel) => {
      // One inline-block per letter, as rendered below: a single text run would
      // measure with kerning the split word never gets.
      const icon = document.createElement('span');
      icon.className = 'lp-channel-icon';
      probe.replaceChildren(
        icon,
        ...channel.name.split('').map((ch) => {
          const letter = document.createElement('span');
          letter.style.display = 'inline-block';
          letter.textContent = ch;
          return letter;
        }),
      );
      return Math.ceil(probe.getBoundingClientRect().width + trail);
    });
    probe.remove();
    setSlot({ widths: measured, trail });
  }, []);

  // Fetched up front, so an icon never pops in after its word.
  useEffect(() => {
    if (prefersReducedMotion()) return;
    for (const { icon } of CHANNELS) if (icon) new Image().src = icon;
  }, []);

  // Plays the per-letter entrance whenever the word changes. Skipped on
  // mount — the first channel ships as static prerendered text, so it must
  // never be seen animating in.
  useLayoutEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    if (prefersReducedMotion()) return;
    rollLetters({
      els: letterEls(wordRef.current),
      keyframes: ENTER_FRAMES,
      duration: IN_MS,
      easing: IN_EASE,
      fill: 'backwards',
    });
  }, [index]);

  useEffect(() => {
    if (still) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;

    const schedule = () => {
      timer = setTimeout(tick, HOLD_MS);
    };

    const tick = async () => {
      const els = letterEls(wordRef.current);
      if (cancelled || els.length === 0) return;
      // Awaiting every letter out — not racing a timer — is what keeps the swap
      // below from ever landing mid-fade. The entrance effect above takes over
      // once the new word is in the DOM.
      await rollLetters({ els, keyframes: EXIT_FRAMES, duration: OUT_MS, easing: OUT_EASE, fill: 'forwards' });
      if (cancelled) return;
      setIndex((i) => (i + 1) % CHANNELS.length);
      schedule();
    };

    schedule();

    return () => {
      cancelled = true;
      clearTimeout(timer);
      for (const el of letterEls(wordRef.current)) for (const a of el.getAnimations()) a.cancel();
    };
  }, [still]);

  const channel = CHANNELS[index] ?? CHANNELS[0];
  if (!channel) return null;

  return (
    /* No overflow clip. Clipping the slot to the line box sheared the descenders
       off "WhatsApp" flat at the baseline, because a glyph's ink extends past the
       box its rect reports. The travel below is short enough, and fades out far
       enough, that nothing needs to be cut. */
    <span
      class="relative mx-[0.05em] inline-flex justify-center align-bottom isolate"
      style={
        slot === null
          ? undefined
          : {
              width: `${slot.widths[index]}px`,
              // Timed to the longest word's full entrance (last letter's delay
              // plus its own duration), not the current word's, so the box
              // never has to outrun a longer word cutting in after a shorter one.
              transition: `width ${IN_MS + (MAX_CHARS - 1) * STAGGER_MS}ms cubic-bezier(0.16, 1, 0.3, 1)`,
            }
      }
    >
      {/* The highlighter wash. It sits on the slot rather than on the word, so it holds its place through the
          stretch every letter spends at zero opacity mid-swap — the headline
          reads as a highlight whose word is changing, never as a hole. */}
      <span class="lp-mark-hl" aria-hidden="true" />
      {/* aria-hidden: split into one span per letter, this would otherwise be
          read out spelled ("S l a c k") instead of as the word. */}
      <span
        ref={wordRef}
        class="inline-flex items-baseline text-ml-fg"
        style={slot ? { paddingRight: `${slot.trail}px` } : undefined}
        aria-hidden="true"
      >
        {/* Keyed by cycle, not by position: every swap mounts fresh spans, which
            is what lets the exit hold `fill: 'forwards'` and never be cancelled
            — the letters it froze are gone before the new word paints. */}
        <span key={`${index}-icon`} class="lp-channel-icon">
          {channel.icon ? <img src={channel.icon} alt="" /> : <Mail strokeWidth={2.4} />}
        </span>
        {channel.name.split('').map((ch, i) => (
          <span key={`${index}-${i}`} class="inline-block">
            {ch}
          </span>
        ))}
      </span>
      <span class="sr-only">{copy.headlineChannel}</span>
    </span>
  );
}
