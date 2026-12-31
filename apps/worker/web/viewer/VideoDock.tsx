import { Slider } from '@base-ui/react/slider';
import { Tooltip } from '@ext/components/Tooltip';
import { GLYPH, geist } from '@ext/lib/geist';
import { glass } from '@ext/lib/glass';
import { getCommentStatus } from '@ext/lib/status-ui';
import { isAnnotationOp, isClosed } from '@marklayer/types/ops';
import { videoClock } from '@marklayer/types/text';
import { cn } from '@marklayer/ui/cn';
import { useSignal, useSignalEffect } from '@preact/signals';
import { Maximize, Minimize, Pause, Play, Volume2, VolumeX } from 'lucide-preact';
import type { ComponentChildren } from 'preact';
import type { VideoState } from '../../shared/frame-protocol';
import { capture } from '../analytics';
import { opLabel } from '../annotationItems';
import { releaseSliderFocus } from '../shared';
import { openAnnotation } from '../viewer-actions';
import { compactChrome } from '../viewer-state';
import { type VideoMark, videoMarks } from './videoMarks';
import { seekToOp, seekVideo, tellVideo, togglePlaying, VIDEO_RATES, videoState } from './videoPlayer';

/** The player under an uploaded video, with what was left on it along the track. Nothing for any other page. */
export function VideoDock() {
  const state = videoState.value;
  return state && <Dock state={state} />;
}

function Dock({ state }: { state: VideoState }) {
  return (
    <section
      aria-label="Video player"
      class={cn(
        'relative z-10 shrink-0 select-none border-t border-(--ds-gray-alpha-400) bg-(--ds-background-100)',
        // The phone bar sits over the bottom of the screen; the desktop toolbar floats level with the controls, between them.
        compactChrome.value ? 'pb-[calc(env(safe-area-inset-bottom,0px)+4.5rem)]' : 'pb-section',
        glass.font,
      )}
      style={{ paddingLeft: 'var(--ml-inset-left,0px)', paddingRight: 'var(--ml-inset-right,0px)' }}
    >
      <Timeline state={state} />
      <div class="flex items-center justify-between px-panel pt-group">
        <div class="flex items-center gap-bond">
          <DockButton label={state.paused ? 'Play' : 'Pause'} shortcut="Space" onClick={togglePlaying}>
            {state.paused ? <Play {...GLYPH} aria-hidden="true" /> : <Pause {...GLYPH} aria-hidden="true" />}
          </DockButton>
          <DockButton label={state.muted ? 'Unmute' : 'Mute'} onClick={() => tellVideo({ muted: !state.muted })}>
            {state.muted ? <VolumeX {...GLYPH} aria-hidden="true" /> : <Volume2 {...GLYPH} aria-hidden="true" />}
          </DockButton>
          <span class="pl-bond text-ui tabular-nums whitespace-nowrap text-(--ds-gray-900)">
            <span class="text-(--ds-gray-1000)">{videoClock(state.time)}</span> / {videoClock(state.duration)}
          </span>
        </div>
        <div class="flex items-center gap-bond">
          <RateButton rate={state.rate} />
          <FullscreenButton />
        </div>
      </div>
    </section>
  );
}

function DockButton({
  label,
  shortcut,
  onClick,
  children,
}: {
  label: string;
  shortcut?: string;
  onClick: () => void;
  children: ComponentChildren;
}) {
  return (
    <button type="button" aria-label={label} onClick={onClick} class={cn(geist.ctl, geist.ctlIdle)}>
      {children}
      <Tooltip text={label} shortcut={shortcut} />
    </button>
  );
}

function RateButton({ rate }: { rate: number }) {
  const next = VIDEO_RATES.find((r) => r > rate) ?? VIDEO_RATES[0];
  return (
    <button
      type="button"
      aria-label={`Speed ${rate}x, change to ${next}x`}
      onClick={() => tellVideo({ rate: next })}
      class={cn(geist.ctl, geist.ctlIdle, 'w-11 text-ui font-medium tabular-nums')}
    >
      {rate}x
      <Tooltip text="Playback speed" />
    </button>
  );
}

/** The whole viewer goes full screen, not the video alone, so the marks and the toolbar come along. */
function FullscreenButton() {
  const on = useSignal(Boolean(document.fullscreenElement));
  useSignalEffect(() => {
    const sync = () => {
      on.value = Boolean(document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  });
  // An iPhone has no full screen for a page.
  if (!document.fullscreenEnabled) return null;
  return (
    <DockButton
      label={on.value ? 'Exit full screen' : 'Full screen'}
      onClick={() => {
        const change = on.value ? document.exitFullscreen() : document.documentElement.requestFullscreen();
        change.catch(() => undefined);
      }}
    >
      {on.value ? <Minimize {...GLYPH} aria-hidden="true" /> : <Maximize {...GLYPH} aria-hidden="true" />}
    </DockButton>
  );
}

function Timeline({ state: { time, duration } }: { state: VideoState }) {
  return (
    <div class="relative mx-panel pt-section">
      <Slider.Root
        value={Math.min(time, duration)}
        min={0}
        max={duration || 1}
        step={0.01}
        largeStep={5}
        onValueChange={(to) => seekVideo(to)}
      >
        <Slider.Control
          className="group flex h-4 w-full cursor-pointer touch-none items-center data-dragging:cursor-grabbing"
          onPointerUp={releaseSliderFocus}
        >
          <Slider.Track className="h-1 w-full rounded-full bg-(--ds-gray-alpha-400)">
            <Slider.Indicator className="rounded-full bg-(--ds-gray-1000)" />
            <Slider.Thumb
              aria-label="Video position"
              getAriaValueText={(_formatted, value) => `${videoClock(value)} of ${videoClock(duration)}`}
              className={cn(
                'size-3 rounded-full bg-(--ds-gray-1000)',
                'has-focus-visible:outline-solid has-focus-visible:outline-2 has-focus-visible:outline-offset-1',
                'has-focus-visible:outline-(--ds-focus-color)',
              )}
            />
          </Slider.Track>
        </Slider.Control>
      </Slider.Root>
      <TimelineMarks duration={duration} />
    </div>
  );
}

/** Its own component: the time above changes every frame of playback, the marks only when someone leaves one. */
function TimelineMarks({ duration }: { duration: number }) {
  return (
    <div class="pointer-events-none absolute inset-x-0 top-0 h-6">
      {videoMarks.value.map((mark) => (
        <TimelineMark key={mark.op.id} mark={mark} duration={duration} />
      ))}
    </div>
  );
}

/** One mark on the track: a comment by its number, as on the picture, anything drawn as a dot in its colour. */
function TimelineMark({ mark: { op, time }, duration }: { mark: VideoMark; duration: number }) {
  const comment = op.tool === 'comment' ? op : null;
  const closed = comment ? isClosed(getCommentStatus(comment)) : false;
  const label = `${isAnnotationOp(op) ? opLabel(op) : op.tool === 'text' ? 'Text' : 'Drawing'} at ${videoClock(time)}`;
  return (
    <button
      type="button"
      aria-label={label}
      onClick={() => {
        if (isAnnotationOp(op) || op.tool === 'text') openAnnotation(op.id);
        else seekToOp(op);
        capture('annotation_located', { tool: op.tool, via: 'timeline' });
      }}
      class="pointer-events-auto absolute bottom-0 grid h-6 w-5 -translate-x-1/2 cursor-pointer appearance-none place-items-center border-none bg-transparent p-0"
      style={{ left: `${duration ? Math.min(100, (time / duration) * 100) : 0}%` }}
    >
      <span
        class={cn(
          'grid place-items-center rounded-full text-mini font-medium tabular-nums text-white',
          comment ? 'size-5' : 'size-2',
        )}
        style={{ background: closed ? 'var(--ds-gray-700)' : op.color }}
      >
        {comment?.num}
      </span>
      <Tooltip text={label} />
    </button>
  );
}
