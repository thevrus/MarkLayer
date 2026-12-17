import { Dialog } from '@base-ui/react/dialog';
import { cn } from '@marklayer/ui/cn';
import { X } from 'lucide-preact';
import { geist } from '../lib/geist';
import { portalContainer } from '../lib/portal';

/** An image full-size over the page; `src: null` is closed. Its own module so the widget can swap it (see widget/build.ts). */
export function Lightbox({ src, alt, onClose }: { src: string | null; alt: string; onClose: () => void }) {
  return (
    <Dialog.Root open={src !== null} onOpenChange={(next: boolean) => !next && onClose()}>
      <Dialog.Portal container={portalContainer.value ?? undefined}>
        <Dialog.Backdrop className="fixed inset-0 z-2147483647 bg-black/70 animate-ml-fade-in" />
        <Dialog.Popup
          className="fixed inset-0 z-2147483647 grid place-items-center p-section outline-none pointer-events-auto"
          onClick={onClose}
        >
          <Dialog.Title className="sr-only">{alt}</Dialog.Title>
          {src !== null && (
            <img
              src={src}
              alt={alt}
              class="max-w-full max-h-full rounded-lg shadow-2xl object-contain"
              onClick={(e) => e.stopPropagation()}
            />
          )}
          <Dialog.Close
            aria-label="Close"
            className={cn(geist.ctlSm, geist.ctlIdle, 'absolute top-4 right-4 text-white hover:text-white')}
          >
            <X size={16} aria-hidden="true" />
          </Dialog.Close>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
