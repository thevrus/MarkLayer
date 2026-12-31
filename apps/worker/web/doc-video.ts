import { DOC_COMMAND, type DocCommand, FRAME_MESSAGE, type FrameMessage } from '../shared/frame-protocol';
import { createDocPage } from './docAnchor';

/** A recorder's WebM carries no length; the browser learns it by seeking past the end. */
const DURATION_TIMEOUT_MS = 5000;

const once = ({ video, event }: { video: HTMLVideoElement; event: string }) =>
  new Promise<void>((resolve, reject) => {
    video.addEventListener(event, () => resolve(), { once: true });
    video.addEventListener('error', () => reject(new Error('unplayable')), { once: true });
  });

async function settleDuration(video: HTMLVideoElement): Promise<void> {
  if (Number.isFinite(video.duration)) return;
  const known = new Promise<void>((resolve) => {
    const check = () => {
      if (!Number.isFinite(video.duration)) return;
      video.removeEventListener('durationchange', check);
      resolve();
    };
    video.addEventListener('durationchange', check);
    setTimeout(resolve, DURATION_TIMEOUT_MS);
  });
  video.currentTime = Number.MAX_SAFE_INTEGER;
  await known;
  video.currentTime = 0;
}

/**
 * The box a video is shown in. Sized from the frame's width alone, never its height: drawings are
 * kept in document px, and everyone in a room shares a width but not a window height.
 */
export function videoBox({ width, height, frameWidth }: { width: number; height: number; frameWidth: number }) {
  // Half the width leaves a 16:9 picture whole in an ordinary window. Small clips are scaled up to it.
  const maxHeight = Math.max(480, frameWidth * 0.5);
  const scale = Math.min(frameWidth / width, maxHeight / height);
  return { width: Math.floor(width * scale), height: Math.floor(height * scale) };
}

/** A video is a document of one page, like an image, played from its own url so only what is watched is fetched. */
export async function renderVideo({ url, root }: { url: string; root: HTMLElement }): Promise<HTMLVideoElement> {
  const video = document.createElement('video');
  video.playsInline = true;
  video.preload = 'auto';
  // The fragment makes iOS Safari paint the first frame rather than leave the box black.
  video.src = `${url}#t=0.001`;
  try {
    await once({ video, event: 'loadedmetadata' });
    // Sound with no picture: the container opened but this browser has no decoder for the video track.
    if (!video.videoWidth) throw new Error('unplayable');
  } catch {
    throw new Error("this browser can't play it. An H.264 MP4 plays everywhere.");
  }

  const box = videoBox({
    width: video.videoWidth,
    height: video.videoHeight,
    frameWidth: document.documentElement.clientWidth,
  });
  const page = createDocPage({ page: 1, ...box });
  page.appendChild(video);
  document.documentElement.classList.add('doc-plays');
  root.appendChild(page);
  await settleDuration(video);
  return video;
}

/** Reports the player to the viewer, whose controls they are, and carries out what those ask for. */
export function serveVideo({
  video,
  post,
  doc,
}: {
  video: HTMLVideoElement;
  post: (message: FrameMessage) => void;
  doc: string;
}): (command: DocCommand) => void {
  /** The newest seek asked for while another was still landing: a scrub outruns the decoder. */
  let queued: number | null = null;

  const send = () => {
    const time = queued ?? video.currentTime;
    post({
      type: FRAME_MESSAGE.docVideo,
      doc,
      time,
      duration: Number.isFinite(video.duration) ? video.duration : time,
      paused: video.paused,
      muted: video.muted,
      rate: video.playbackRate,
    });
  };
  const seek = (to: number) => {
    const time = Math.max(0, Number.isFinite(video.duration) ? Math.min(to, video.duration) : to);
    if (video.seeking) queued = time;
    else video.currentTime = time;
    send();
  };
  const play = async () => {
    try {
      await video.play();
    } catch {
      // Sound needs a gesture in this document, and the press was in the viewer's: play silently, with unmute on offer.
      video.muted = true;
      await video.play().catch(() => undefined);
    }
    send();
  };
  // `timeupdate` fires four times a second, too coarse for a mark that belongs to one moment.
  const follow = () => {
    send();
    if (!video.paused) requestAnimationFrame(follow);
  };

  video.addEventListener('seeked', () => {
    if (queued !== null) {
      video.currentTime = queued;
      queued = null;
    }
    send();
  });
  video.addEventListener('play', follow);
  for (const event of ['pause', 'ended', 'volumechange', 'ratechange', 'durationchange'])
    video.addEventListener(event, send);
  video.addEventListener('click', () => {
    if (video.paused) void play();
    else video.pause();
  });
  send();

  return (command) => {
    if (command.type !== DOC_COMMAND.video) return;
    if (command.muted !== undefined) video.muted = command.muted;
    if (command.rate !== undefined) video.playbackRate = command.rate;
    if (command.playing === false) video.pause();
    if (command.time !== undefined) seek(command.time);
    if (command.playing) void play();
  };
}
