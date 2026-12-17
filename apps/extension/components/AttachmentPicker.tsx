import { MAX_ATTACHMENTS } from '@marklayer/types/ops';
import { UPLOAD_IMAGE_ACCEPT } from '@marklayer/types/uploads';
import { cn } from '@marklayer/ui/cn';
import { ImagePlus, Loader2, X } from 'lucide-preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { useCardHold } from '../lib/card-hold';
import { geist } from '../lib/geist';
import { compressImage } from '../lib/image';
import { Lightbox } from './Lightbox';
import { Tooltip } from './Tooltip';

/**
 * Upload queue for one composer's attachments. `upload` is injected rather than
 * imported because the extension and the web app reach the same `/f` endpoint
 * through different origins (absolute vs. relative) — same split as every other
 * network call shared between the two (see `share.ts` vs. `projects.ts`).
 */
export function useAttachments({
  upload,
  pending,
}: {
  upload: (file: File | Blob) => Promise<string | null>;
  /** The pin's screenshot, captured at the click and never shown in the composer. It stays in
   *  this browser until `late` uploads it on Post. */
  pending?: Promise<Blob | null>;
}) {
  const [ids, setIds] = useState<string[]>([]);
  // Mirrors `ids` so `settled` can read the list as it is after an await, not as it was at render.
  const idsRef = useRef<string[]>([]);
  const inflight = useRef(new Set<Promise<unknown>>());
  const [uploading, setUploading] = useState(0);
  /** Whether the pin's screenshot will take a slot: counted from the click until it settles empty. */
  const [hasShot, setHasShot] = useState(pending !== undefined);

  // Mount-only: a capture that comes back empty frees its slot; a landed shot is held silently for `late`.
  useEffect(() => {
    if (!pending) return;
    let closed = false;
    pending
      .catch(() => null)
      .then((blob) => {
        if (!closed && !blob) setHasShot(false);
      });
    return () => {
      closed = true;
    };
  }, []);

  const updateIds = (next: (prev: string[]) => string[]) => {
    idsRef.current = next(idsRef.current);
    setIds(idsRef.current);
  };

  const track = (job: Promise<string | null>) => {
    setUploading((n) => n + 1);
    const done: Promise<unknown> = job
      .catch(() => null)
      .then((id) => {
        if (id) updateIds((prev) => [...prev, id]);
        inflight.current.delete(done);
        setUploading((n) => n - 1);
      });
    inflight.current.add(done);
  };

  const addFiles = (files: Iterable<File>) => {
    let slots = MAX_ATTACHMENTS - ids.length - uploading - (hasShot ? 1 : 0);
    for (const file of files) {
      if (slots <= 0) break;
      if (!file.type.startsWith('image/')) continue;
      slots--;
      // A canvas re-encode would flatten a GIF to its first frame, so those
      // upload as-is; every other format gets downscaled and recompressed —
      // the anonymous endpoint has no auth to gate volume by otherwise.
      track((file.type === 'image/gif' ? Promise.resolve(file) : compressImage(file)).then(upload));
    }
  };

  /** Every chosen attachment once landed (never the pin's screenshot, which `late` uploads after Post); `timeoutMs` bounds the wait, an upload fetch having no deadline of its own. */
  const settled = async (timeoutMs?: number): Promise<string[]> => {
    const deadline = timeoutMs === undefined ? Number.POSITIVE_INFINITY : Date.now() + timeoutMs;
    while (inflight.current.size && Date.now() < deadline) {
      const draining = Promise.all(inflight.current);
      if (timeoutMs === undefined) await draining;
      else
        await Promise.race([
          draining,
          new Promise((resolve) => setTimeout(resolve, Math.max(deadline - Date.now(), 0))),
        ]);
    }
    return idsRef.current;
  };

  /** Uploads the pin's screenshot, waiting out its capture: called on Post, and only there. Null when there is
   *  none or the upload failed. */
  const late = async (): Promise<string | null> => {
    if (!pending) return null;
    const blob = await pending.catch(() => null);
    return blob ? upload(blob).catch(() => null) : null;
  };

  /** Pulls image files out of a paste event, so a screenshot on the clipboard attaches the same way a picked file does. */
  const onPaste = (e: ClipboardEvent) => {
    const files = [...(e.clipboardData?.items ?? [])]
      .filter((item) => item.kind === 'file' && item.type.startsWith('image/'))
      .map((item) => item.getAsFile())
      .filter((f): f is File => f !== null);
    if (files.length) addFiles(files);
  };

  return {
    ids,
    /** Gates a composer's submit: an in-flight paste-upload has no second chance to attach once the comment is posted. */
    uploading: uploading > 0,
    late,
    /** Attachments the author chose; the pin's own screenshot alone does not make a comment. */
    picked: ids.length,
    full: ids.length + uploading + (hasShot ? 1 : 0) >= MAX_ATTACHMENTS,
    addFiles,
    onPaste,
    settled,
    remove: (id: string) => updateIds((prev) => prev.filter((x) => x !== id)),
    reset: () => updateIds(() => []),
  };
}

export type Attachments = ReturnType<typeof useAttachments>;

/** The strip both composer layouts lay their thumbs out on. */
const STRIP = 'flex items-center gap-item flex-wrap mt-item';

function Thumb({ src, onRemove }: { src: string; onRemove: () => void }) {
  return (
    <div class="relative shrink-0">
      <img
        src={src}
        alt="Attached screenshot"
        class="h-10 w-10 rounded-md object-cover border border-(--ds-gray-alpha-400)"
      />
      <button
        type="button"
        onClick={onRemove}
        aria-label="Remove screenshot"
        class="absolute -top-2 -right-2 grid place-items-center h-4 w-4 rounded-full
               bg-(--ds-gray-1000) text-(--ds-background-100) cursor-pointer border-none p-0
               outline-none transition-colors duration-ml-fast ease-out hover:bg-(--ds-gray-1000)/90
               focus-visible:outline-solid focus-visible:outline-2
               focus-visible:outline-offset-1 focus-visible:outline-(--ds-focus-color)"
      >
        <X size={10} strokeWidth={2.5} aria-hidden="true" />
      </button>
    </div>
  );
}

/** Unwrapped thumbs, so the strip and the strip-plus-button share one copy of the markup.
 *  Only attachments the author picked appear here; the pin's own screenshot is taken silently. */
function Thumbs({ attachments, resolveUrl }: { attachments: Attachments; resolveUrl: (id: string) => string }) {
  return (
    <>
      {attachments.ids.map((id) => (
        <Thumb key={id} src={resolveUrl(id)} onRemove={() => attachments.remove(id)} />
      ))}
      {attachments.uploading && (
        <div
          role="status"
          class="h-10 rounded-md border border-dashed border-(--ds-gray-alpha-400) px-group flex items-center gap-item
                 text-meta text-(--ds-gray-900) shrink-0"
        >
          <Loader2 size={14} class="animate-spin text-(--ds-gray-700)" aria-hidden="true" />
          Uploading…
        </div>
      )}
    </>
  );
}

/**
 * Thumbnail strip for a composer's in-progress attachments. Renders nothing
 * when there is nothing to show, so a plain-text reply costs it no vertical
 * space. `resolveUrl` turns an upload id into a servable `src`, same
 * extension/web split as `upload` above.
 */
export function AttachmentThumbs({
  attachments,
  resolveUrl,
  class: className,
}: {
  attachments: Attachments;
  resolveUrl: (id: string) => string;
  /** Aligns the strip with whatever horizontal inset the surrounding composer uses. */
  class?: string;
}) {
  if (attachments.ids.length === 0 && !attachments.uploading) return null;
  return (
    <div class={cn(STRIP, className)}>
      <Thumbs attachments={attachments} resolveUrl={resolveUrl} />
    </div>
  );
}

/** Bare add-image icon button. Meant to sit inline in a composer's action row, next to Cancel/Reply. */
export function AttachButton({ attachments, label }: { attachments: Attachments; label?: boolean }) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <>
      <button
        type="button"
        disabled={attachments.full}
        onClick={() => inputRef.current?.click()}
        aria-label={label ? undefined : 'Attach a screenshot'}
        class={cn(
          geist.ctlXs,
          geist.ctlIdle,
          label && geist.ctlLabel,
          'disabled:opacity-40 disabled:pointer-events-none',
        )}
      >
        <ImagePlus size={14} strokeWidth={1.75} aria-hidden="true" />
        {label && 'Image'}
        <Tooltip text="Attach a screenshot" />
      </button>
      <input
        ref={inputRef}
        type="file"
        accept={UPLOAD_IMAGE_ACCEPT}
        multiple
        class="hidden"
        onChange={(e) => {
          const input = e.currentTarget;
          if (input.files) attachments.addFiles(input.files);
          input.value = '';
        }}
      />
    </>
  );
}

/**
 * A reply composer's action row: attach on the left, Cancel and Reply on the
 * right. Shared for the same reason the attach controls above are — the
 * extension's `ThreadCard` and the web app's `AnnotationDetail` are the same
 * composer twice, and a restyle here has to land on both. `onCancel` need not
 * clear the queue; that is this row's job either way.
 */
export function ComposerActions({
  attachments,
  onCancel,
  onSubmit,
}: {
  attachments: Attachments;
  onCancel: () => void;
  onSubmit: () => void;
}) {
  return (
    <div class="flex items-center justify-between gap-bond px-item pb-item pt-bond">
      <AttachButton attachments={attachments} />
      <div class="flex items-center gap-bond">
        <button
          type="button"
          onClick={() => {
            attachments.reset();
            onCancel();
          }}
          class={cn(geist.bareBtn, geist.bareBtnQuiet, 'font-medium h-6 px-item')}
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onSubmit}
          disabled={attachments.uploading}
          class={cn(
            geist.ctlOn,
            'inline-flex items-center justify-center h-6 px-group rounded-md border-none cursor-pointer outline-none',
            'text-meta font-medium disabled:pointer-events-none disabled:opacity-50',
          )}
        >
          Reply
        </button>
      </div>
    </div>
  );
}

/** A posted comment or reply's own attachments: thumbnails that open full-size in a lightbox,
 *  not a new tab, so the reviewer never leaves the page they are annotating. */
export function AttachmentGallery({ ids, resolveUrl }: { ids: string[]; resolveUrl: (id: string) => string }) {
  const hold = useCardHold();
  const [open, setOpen] = useState<string | null>(null);
  if (ids.length === 0) return null;
  // A hover card would close as the lightbox portals out of it; the hold keeps it up until the lightbox is gone.
  const show = (id: string | null) => {
    setOpen(id);
    hold?.(id !== null);
  };
  return (
    <div class={STRIP}>
      {ids.map((id) => (
        <button
          key={id}
          type="button"
          onClick={() => show(id)}
          aria-label="View screenshot"
          class="shrink-0 p-0 border-none bg-transparent cursor-zoom-in rounded-md outline-none
                 focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-1
                 focus-visible:outline-(--ds-focus-color)"
        >
          <img
            src={resolveUrl(id)}
            alt="Attached screenshot"
            class="block h-14 w-14 rounded-md object-cover border border-(--ds-gray-alpha-400)"
          />
        </button>
      ))}
      <Lightbox src={open ? resolveUrl(open) : null} alt="Attached screenshot" onClose={() => show(null)} />
    </div>
  );
}
