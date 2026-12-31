import { storeFile } from '@ext/lib/share';
import { toast } from '@ext/lib/toasts';
import { isStoredUpload } from '@marklayer/brand/links';
import {
  HTML_CONTENT_TYPE,
  isClipFile,
  isZipFile,
  MAX_CLIP_BYTES,
  MAX_HTML_BYTES,
  MAX_UPLOAD_BYTES,
  MAX_ZIP_BYTES,
  PICKABLE_TYPES,
} from '@marklayer/types/uploads';
import { type Signal, useSignal } from '@preact/signals';
import { useCallback, useEffect, useRef } from 'preact/hooks';
import { capture } from '../analytics';
import type { OpenedKind, UploadKind } from '../projects';
import { inputPageUrl, navigateTo } from '../projects';

/** What a drag in flight will become on release: a stored file, or a page to open. */
export type DragKind = UploadKind | 'link';

const ACCEPTED = new Set(PICKABLE_TYPES);

const MB = 1024 * 1024;

/** The refusals a person can act on: too big, or not a kind we render. */
const FILE_REFUSALS = {
  413: `That file is larger than ${MAX_UPLOAD_BYTES / MB}MB`,
  415: 'That has to be a PDF, an image or a video',
};
/** Not about the file: the per-IP limiter, and the product-wide daily upload budget. */
const BUSY: Record<number, string> = {
  429: 'Too many uploads at once. Try again in a minute',
  503: "Today's upload limit has been reached. Try again tomorrow",
};
const REFUSALS: Record<OpenedKind, Record<number, string>> = {
  pdf: FILE_REFUSALS,
  image: FILE_REFUSALS,
  video: {
    413: `That video is larger than ${MAX_CLIP_BYTES / MB}MB`,
    415: "That video can't be played here. Export it as an H.264 MP4 and try again",
  },
  html: {
    413: `That page is larger than ${MAX_HTML_BYTES / MB}MB`,
    415: "That file isn't a readable HTML page",
  },
  zip: {
    413: `That zip is over ${MAX_ZIP_BYTES / MB}MB or holds too many or too-large files`,
    415: "That zip can't be read. Is it damaged or password-protected?",
    422: 'That zip has no HTML page to open',
  },
};

/** dragover repeats every ~350ms in Firefox, the slowest; a longer silence means the drag went elsewhere. */
const DRAG_IDLE_MS = 800;

/** A file with no type (some drags report none) is judged by its name; the server sniffs either way. */
function kindOf(file: File): OpenedKind {
  if (isZipFile(file)) return 'zip';
  if (isClipFile(file)) return 'video';
  if (file.type === HTML_CONTENT_TYPE || /\.html?$/i.test(file.name)) return 'html';
  return file.type === 'application/pdf' || (!file.type && /\.pdf$/i.test(file.name)) ? 'pdf' : 'image';
}

const PROBE_TIMEOUT_MS = 8000;

/** Whether this browser can show the video, asked before a long upload rather than after it. */
async function playsHere(file: File): Promise<boolean> {
  const src = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.preload = 'metadata';
  video.muted = true;
  try {
    return await new Promise<boolean>((resolve) => {
      // No picture means the container opened but its video track has no decoder.
      video.onloadedmetadata = () => resolve(video.videoWidth > 0);
      video.onerror = () => resolve(false);
      // A browser that will not say is not a reason to refuse.
      setTimeout(() => resolve(true), PROBE_TIMEOUT_MS);
      video.src = src;
    });
  } finally {
    video.removeAttribute('src');
    // Lets go of the file, which would otherwise be read again through a dead URL.
    video.load();
    URL.revokeObjectURL(src);
  }
}

/** What is wrong with a video as the status the server would answer with, or 0. */
async function clipRefusal(file: File): Promise<number> {
  if (file.size > MAX_CLIP_BYTES) return 413;
  return (await playsHere(file)) ? 0 : 415;
}

const carriesSource = (dt: DataTransfer) => dt.types.includes('Files') || dt.types.includes('text/uri-list');

/** Only kind and type are readable before the drop. Files win over a link: a dragged page image carries both. */
function draggedKind(dt: DataTransfer): DragKind | null {
  for (const item of Array.from(dt.items)) {
    if (item.kind !== 'file') continue;
    if (item.type === 'application/pdf') return 'pdf';
    if (item.type === HTML_CONTENT_TYPE || isZipFile({ type: item.type, name: '' })) return 'html';
    if (item.type.startsWith('image/')) return 'image';
    if (item.type.startsWith('video/')) return 'video';
  }
  return dt.types.includes('text/uri-list') ? 'link' : null;
}

/** The first entry of a dropped URI list. Plain text is ignored: the drag never lit the field for it. */
function droppedLink(dt: DataTransfer): string | null {
  const listed = dt
    .getData('text/uri-list')
    .split(/\r?\n/)
    .find((line) => line && !line.startsWith('#'));
  const text = listed?.trim() ?? '';
  return inputPageUrl(text);
}

/**
 * Taking a local file instead of a URL: store it first, then annotate it at the
 * path it comes back as.
 *
 * Takes a file or link dropped anywhere on the page (an ignored drop would navigate
 * the tab to the file and throw away whatever the person was doing), and a pasted
 * file: a screenshot, or one copied in the Finder.
 */
export function useLandingUpload(): {
  fileInputRef: { current: HTMLInputElement | null };
  /** The kind of file in flight, so the field can say what it is waiting on. */
  uploading: Signal<UploadKind | null>;
  /** A file or link is being dragged over the page. */
  dragging: Signal<boolean>;
  /** What that drag is, when the browser says before the drop; null for a file whose type it withholds. */
  dragKind: Signal<DragKind | null>;
  uploadFile: (file: File) => Promise<void>;
} {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const uploading = useSignal<UploadKind | null>(null);
  const dragging = useSignal(false);
  const dragKind = useSignal<DragKind | null>(null);

  const uploadFile = useCallback(async (file: File) => {
    if (uploading.value) return;
    // The field swaps to the file's kind while it uploads, hiding whatever had focus.
    const focused = document.activeElement;
    const kind = kindOf(file);
    uploading.value = kind === 'zip' ? 'html' : kind;
    try {
      let refused = kind === 'video' ? await clipRefusal(file) : 0;
      const stored = refused
        ? null
        : await storeFile(file, {
            kind: kind === 'video' ? 'clip' : kind === 'html' || kind === 'zip' ? kind : undefined,
            onRefused: (status) => {
              refused = status;
            },
          });
      // The server names the path: a zip's entry page is wherever it was found.
      if (stored && isStoredUpload(stored.url)) navigateTo({ url: stored.url, source: 'hero_upload', kind });
      else {
        capture('upload_failed', { kind, status: refused || null });
        toast(REFUSALS[kind][refused] ?? BUSY[refused] ?? 'Could not upload that file', { type: 'error' });
      }
    } catch {
      capture('upload_failed', { kind, status: 'network' });
      toast('Could not upload that file', { type: 'error' });
    } finally {
      uploading.value = null;
      // A frame later, once the field it came from is back on screen.
      if (focused instanceof HTMLElement) requestAnimationFrame(() => focused.focus());
    }
  }, []);

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target;
      // A comment or a text note takes a paste as words, never as an upload.
      if (target instanceof HTMLTextAreaElement || (target instanceof HTMLElement && target.isContentEditable)) return;
      if (target instanceof HTMLInputElement && target.name !== 'url') return;
      const file = Array.from(e.clipboardData?.files ?? []).find((f) => ACCEPTED.has(f.type) || kindOf(f) !== 'image');
      if (!file) return;
      // In the URL field, copied cells' text beats the image rendition riding with it; a Finder
      // copy's only text is the file's own name, so that still uploads.
      const text = e.clipboardData?.getData('text/plain').trim();
      if (target instanceof HTMLInputElement && text && text !== file.name) return;
      e.preventDefault();
      void uploadFile(file);
    };
    let idle: ReturnType<typeof setTimeout> | undefined;
    const settle = () => {
      clearTimeout(idle);
      dragging.value = false;
      dragKind.value = null;
    };
    // preventDefault on every drag, relevant or not, so a stray drop never navigates the tab away.
    const onDragOver = (e: DragEvent) => {
      e.preventDefault();
      const dt = e.dataTransfer;
      if (!dt || !carriesSource(dt)) return;
      dragging.value = true;
      dragKind.value = draggedKind(dt);
      clearTimeout(idle);
      idle = setTimeout(settle, DRAG_IDLE_MS);
    };
    // Crossing into a child fires this too, so only a point on the viewport's rim means the pointer left.
    const onDragLeave = (e: DragEvent) => {
      if (e.clientX > 0 && e.clientY > 0 && e.clientX < window.innerWidth && e.clientY < window.innerHeight) return;
      settle();
    };
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      settle();
      const dt = e.dataTransfer;
      if (!dt || uploading.value) return;
      const file = dt.files[0];
      if (file) {
        void uploadFile(file);
        return;
      }
      const url = droppedLink(dt);
      if (url) navigateTo({ url, source: 'hero_drop' });
    };
    window.addEventListener('dragenter', onDragOver);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    window.addEventListener('paste', onPaste);
    return () => {
      clearTimeout(idle);
      window.removeEventListener('dragenter', onDragOver);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
      window.removeEventListener('paste', onPaste);
    };
  }, [uploadFile]);

  return { fileInputRef, uploading, dragging, dragKind, uploadFile };
}
