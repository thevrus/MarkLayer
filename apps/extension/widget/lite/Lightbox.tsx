import { cn } from '@marklayer/ui/cn';
import { X } from 'lucide-preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import type * as Real from '../../components/Lightbox';
import { geist } from '../../lib/geist';
import { pushDismisser } from '../../lib/keymap';

// Widget stand-in, for size: Base UI's Dialog was a fifth of the bundle. A native modal
// <dialog> gives the top layer, focus trap and Escape for free.

export const Lightbox: typeof Real.Lightbox = ({ src, alt, onClose }) => {
  const ref = useRef<HTMLDialogElement>(null);
  const open = src !== null;
  // On the Escape stack, so the widget's own Escape closes this and keeps comment mode.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!open || !el) return;
    el.showModal();
    return pushDismisser(() => el.close());
  }, [open]);

  if (src === null) return <></>;
  return (
    <dialog
      ref={ref}
      aria-label={alt}
      onClose={onClose}
      // The box is the whole viewport, so any click but the image's lands here. `close()`, not
      // `onClose`, so focus returns to the thumbnail before the dialog unmounts.
      onClick={(e) => e.currentTarget.close()}
      class="fixed inset-0 m-0 size-full max-w-none max-h-none grid place-items-center p-section border-none bg-transparent
             outline-none pointer-events-auto backdrop:bg-black/70 animate-ml-fade-in"
    >
      <img
        src={src}
        alt={alt}
        class="max-w-full max-h-full rounded-lg shadow-2xl object-contain"
        onClick={(e) => e.stopPropagation()}
      />
      <button
        type="button"
        aria-label="Close"
        class={cn(geist.ctlSm, geist.ctlIdle, 'absolute top-4 right-4 text-white hover:text-white')}
      >
        <X size={16} aria-hidden="true" />
      </button>
    </dialog>
  );
};
