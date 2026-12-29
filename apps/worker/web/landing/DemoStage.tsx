import { ChevronLeft, ChevronRight, Lock } from 'lucide-preact';
import { DEMO_ROOM } from '../../shared/demo-room';
import { DemoWindow } from './DemoWindow';
import { canEmbedRoom } from './landing-state';
import { MarkerStrokes } from './MarkerStrokes';

/** macOS's close, minimise and zoom, in the system's own colours. */
const LIGHTS = ['#ff5f57', '#febc2e', '#28c840'];

/** The live viewer in a browser window standing on the highlighter strokes, with a review playing inside it. */
export function DemoStage() {
  return (
    <figure class="m-0">
      <div class="relative isolate">
        {/* Out to both screen edges; `.lp-board` clips the scrollbar's width of overhang. */}
        <MarkerStrokes class="pointer-events-none absolute top-0 left-1/2 -z-1 h-full w-screen max-w-none -translate-x-1/2" />
        <div class="lp-window">
          {/* Browser chrome, Safari's at rest: the lights, back and forward, the address in the middle.
              Not on a phone, where the picture under it is a close-up and not a browser window. */}
          <div
            class="lp-window-bar hidden h-11 shrink-0 grid-cols-[1fr_minmax(0,30rem)_1fr] items-center gap-group px-panel font-ui sm:grid"
            aria-hidden="true"
          >
            <span class="flex items-center gap-panel">
              <span class="flex gap-item">
                {LIGHTS.map((color) => (
                  <i key={color} class="lp-window-light" style={{ background: color }} />
                ))}
              </span>
              <span class="flex items-center gap-item text-ml-fg/30">
                <ChevronLeft size={18} strokeWidth={2} />
                <ChevronRight size={18} strokeWidth={2} />
              </span>
            </span>
            <span class="flex h-7 min-w-0 items-center justify-center gap-bond rounded-md bg-ml-fg/[0.06] px-group text-meta text-ml-fg/70">
              <Lock size={11} strokeWidth={2.25} class="shrink-0 text-ml-fg/45" />
              <span class="truncate">marklayer.app/s/{DEMO_ROOM.id}</span>
            </span>
          </div>
          <DemoWindow />
        </div>
      </div>
      <figcaption class="mx-auto mt-section max-w-[60ch] text-center text-ui-lg text-balance text-ml-fg/75">
        {canEmbedRoom()
          ? 'A live Wikipedia article in a shared room. Draw on it; everyone reading this page sees it. The board resets every hour.'
          : 'A Wikipedia article, marked up on a shared link. Open this page on a computer to draw on it live.'}
      </figcaption>
    </figure>
  );
}
