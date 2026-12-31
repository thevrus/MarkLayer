import { activeTool } from '@ext/lib/tool-state';
import type { DrawOp } from '@ext/lib/types';
import { opVideoTime } from '@marklayer/types/ops';
import { computed, useSignalEffect } from '@preact/signals';
import { DOC_COMMAND, type DocCommand } from '../../shared/frame-protocol';
import { commentPopover, seekVideoTo, textInput } from '../ui-state';
import { compactChrome, placedMoment, videoMoment } from '../viewer-state';
import { tellViewerFrame, viewerLink } from './viewerLink';

/** The player of the video in the frame, or null when the page is anything else. */
export const videoState = viewerLink.video;

/** For a reader that only asks whether there is one: `videoState` changes on every frame of playback. */
export const hasVideo = computed(() => videoState.value !== null);

/** The video's box in the frame, on a phone, where the stage zooms to it. */
export const phoneVideoBox = computed(() =>
  compactChrome.value && hasVideo.value ? (viewerLink.pages.value?.spans[0] ?? null) : null,
);

export const VIDEO_RATES = [0.5, 1, 1.5, 2];

type VideoChange = Omit<Extract<DocCommand, { type: typeof DOC_COMMAND.video }>, 'type' | 'doc'>;

/** A moment asked for before the video could play: a comment link opens its thread first. */
let awaited: number | null = null;

export function tellVideo(change: VideoChange) {
  const doc = videoState.peek()?.doc;
  if (doc) tellViewerFrame({ type: DOC_COMMAND.video, doc, ...change });
}

/** Stops on a moment: a mark is about one frame, which playing on would lose. */
export function seekVideo(time: number) {
  if (videoState.peek()) tellVideo({ time, playing: false });
  else awaited = time;
}

/** Takes the video to where an annotation was left; nothing for one that is not on a video. */
export function seekToOp(op: DrawOp) {
  const time = opVideoTime(op);
  if (time !== undefined) seekVideo(time);
}

export function togglePlaying() {
  const state = videoState.peek();
  if (!state) return;
  // A marking tool holds the picture still, so playing puts it away.
  if (state.paused) activeTool.value = 'navigate';
  tellVideo({ playing: state.paused });
}

/** Moves by `delta` seconds, held to the video. */
export function nudgeVideo(delta: number) {
  const state = videoState.peek();
  if (state) seekVideo(Math.min(state.duration, Math.max(0, state.time + delta)));
}

/** Keeps the page's marks on the video's clock, and the video still while something is being placed on it. */
export function useVideoPlayer() {
  useSignalEffect(() => {
    videoMoment.value = videoState.value?.time ?? null;
  });

  useSignalEffect(() => {
    seekVideoTo.value = seekVideo;
    return () => {
      seekVideoTo.value = null;
    };
  });

  useSignalEffect(() => {
    if (!videoState.value || awaited === null) return;
    const time = awaited;
    awaited = null;
    seekVideo(time);
  });

  useSignalEffect(() => {
    if (activeTool.value !== 'navigate' && videoState.peek()?.paused === false) tellVideo({ playing: false });
  });

  useSignalEffect(() => {
    const placing = commentPopover.value ?? textInput.value;
    placedMoment.value = placing ? videoMoment.peek() : null;
  });
}
