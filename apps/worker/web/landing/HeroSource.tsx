import { Tabs } from '@base-ui/react/tabs';
import {
  CLIP_ACCEPT,
  HTML_ACCEPT,
  MAX_CLIP_BYTES,
  MAX_HTML_BYTES,
  MAX_UPLOAD_BYTES,
  MAX_ZIP_BYTES,
  UPLOAD_FORMATS,
  UPLOAD_IMAGE_ACCEPT,
  ZIP_ACCEPT,
} from '@marklayer/types/uploads';
import { cn } from '@marklayer/ui/cn';
import { useSignal } from '@preact/signals';
import { ArrowRight, FileCode, FileText, Film, Globe, Image, type LucideIcon } from 'lucide-preact';
import { nanoid } from 'nanoid';
import { useRef } from 'preact/hooks';
import { SAMPLE_WIDTH, sampleOps, samplePath } from '../../shared/samples';
import { capture } from '../analytics';
import type { UploadKind } from '../projects';
import { inputPageUrl, navigateTo, submittedPageUrl } from '../projects';
import { useHeroPin } from './useHeroPin';
import { useLandingUpload } from './useLandingUpload';
import { useTypedPlaceholder } from './useTypedPlaceholder';

type Source = 'website' | UploadKind;

const SOURCES: { id: Source; label: string }[] = [
  { id: 'website', label: 'Website' },
  { id: 'pdf', label: 'PDF' },
  { id: 'image', label: 'Image' },
  { id: 'video', label: 'Video' },
  { id: 'html', label: 'HTML' },
];

const isSource = (v: unknown): v is Source => SOURCES.some((s) => s.id === v);

const SUGGESTIONS = [
  { name: 'Wikipedia', url: 'https://en.wikipedia.org/wiki/Web_annotation' },
  { name: 'Example.com', url: 'https://example.com/' },
];

const LIMIT = `up to ${MAX_UPLOAD_BYTES / 1024 / 1024}MB`;
// Read off the sniffer's table, so the hint cannot name a format the server refuses.
const IMAGE_NAMES = new Intl.ListFormat('en-GB', { type: 'disjunction' }).format(
  UPLOAD_FORMATS.filter((f) => f.contentType.startsWith('image/')).map((f) => f.extension.toUpperCase()),
);

const FILES: Record<
  UploadKind,
  { icon: LucideIcon; prompt: string; action: string; accept: string; hint: string; sample: string }
> = {
  pdf: {
    icon: FileText,
    prompt: 'Drop a PDF here',
    action: 'Choose PDF',
    accept: 'application/pdf',
    hint: `Any PDF ${LIMIT}`,
    sample: 'Try a sample PDF',
  },
  image: {
    icon: Image,
    prompt: 'Drop or paste an image',
    action: 'Choose image',
    accept: UPLOAD_IMAGE_ACCEPT,
    hint: `${IMAGE_NAMES}, ${LIMIT}`,
    sample: 'Try a sample image',
  },
  video: {
    icon: Film,
    prompt: 'Drop a video here',
    action: 'Choose video',
    accept: CLIP_ACCEPT,
    hint: `MP4, MOV or WebM, up to ${MAX_CLIP_BYTES / 1024 / 1024}MB`,
    sample: 'Try a sample video',
  },
  html: {
    icon: FileCode,
    prompt: 'Drop an HTML file or a zip',
    action: 'Choose file',
    accept: `${HTML_ACCEPT},${ZIP_ACCEPT}`,
    hint: `HTML up to ${MAX_HTML_BYTES / 1024 / 1024}MB, or a zip up to ${MAX_ZIP_BYTES / 1024 / 1024}MB`,
    sample: 'Try a sample page',
  },
};

const openSample = (kind: UploadKind) =>
  navigateTo({
    url: samplePath(kind),
    source: `sample_${kind}`,
    kind,
    board: { ops: sampleOps({ kind, newId: nanoid, now: Date.now() }), width: SAMPLE_WIDTH },
  });

/* The fields share one shell, so switching never moves the hero or the pin measured off it. */
const FIELD_CLS = 'lp-panel lp-field flex w-full items-center gap-group rounded-full py-item pl-panel pr-item font-ui';
const HINT_CLS =
  'lp-fade-up mt-panel flex flex-wrap items-center justify-center gap-x-panel gap-y-item text-ui-lg text-ml-fg/75';
const SUGGESTION_CLS =
  '-my-group inline-flex min-h-11 cursor-pointer items-center rounded border-none bg-transparent py-group text-ui-lg text-ml-fg underline underline-offset-2 decoration-ml-fg/30 transition-colors hover:text-ml-fg';

/**
 * Website, PDF, image, video or HTML page, picked from a segmented control over one field. A file or link dropped
 * anywhere on the page is taken under any segment: the control follows what is being dragged, and
 * a file's kind while it uploads.
 */
export function HeroSource() {
  const fieldRef = useRef<HTMLDivElement>(null);
  const { fileInputRef, uploading, dragging, dragKind, uploadFile } = useLandingUpload();
  const source = useSignal<Source>('website');
  const urlReady = useSignal(false);
  const placeholder = useTypedPlaceholder();
  useHeroPin(fieldRef);

  const dragged = dragKind.value === 'link' ? 'website' : dragKind.value;
  const tab = uploading.value ?? dragged ?? source.value;
  const choose = () => {
    if (!uploading.value) fileInputRef.current?.click();
  };

  return (
    <Tabs.Root
      value={tab}
      onValueChange={(v) => {
        if (!isSource(v) || v === source.value) return;
        source.value = v;
        capture('hero_source_selected', { source: v });
      }}
      className="contents"
    >
      <Tabs.List
        activateOnFocus
        aria-label="What to annotate"
        className="lp-fade-up relative mt-region grid w-full max-w-[560px] grid-cols-5 rounded-full bg-white/85 p-bond shadow-(--ds-shadow-border-small) backdrop-blur-sm"
        style={{ animationDelay: '0.15s' }}
      >
        {SOURCES.map(({ id, label }) => (
          <Tabs.Tab
            key={id}
            value={id}
            className="relative z-1 h-8 cursor-pointer rounded-full border-none bg-transparent font-ui text-ui-lg font-medium tracking-ui text-ml-fg/70 transition-colors duration-ml-base hover:text-ml-fg data-active:text-ml-fg"
          >
            {label}
          </Tabs.Tab>
        ))}
        <Tabs.Indicator className="lp-seg-thumb" />
      </Tabs.List>

      <div
        ref={fieldRef}
        class="lp-fade-up mt-group w-full max-w-[560px] text-left"
        style={{ animationDelay: '0.15s' }}
      >
        {/* Kept mounted so a half-typed URL survives a look at the other segments. */}
        <Tabs.Panel value="website" keepMounted tabIndex={-1}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const el = e.currentTarget.elements.namedItem('url');
              if (!(el instanceof HTMLInputElement)) return;
              const url = submittedPageUrl(el.value);
              if (url) navigateTo({ url, source: 'hero_form' });
            }}
          >
            <div class={FIELD_CLS} data-dropping={dragging.value ? 'true' : undefined}>
              <Globe size={17} class="shrink-0 text-ml-fg/60" aria-hidden="true" />
              {/* 16px at every width: iOS Safari zooms the page, iPad included,
                  when a focused field's text is smaller. The visible label is the
                  placeholder, so the name is carried for screen readers. */}
              <input
                name="url"
                type="text"
                inputMode="url"
                aria-label="Page URL to annotate"
                placeholder={dragKind.value === 'link' ? 'Release to open this link…' : placeholder.text.value}
                autocomplete="url"
                onFocus={placeholder.stop}
                class="h-11 min-w-0 flex-1 bg-transparent border-none text-ml-fg text-base placeholder:text-ml-fg/60 outline-none"
                onInput={(e) => {
                  urlReady.value = inputPageUrl(e.currentTarget.value) !== null;
                }}
              />
              <button
                type="submit"
                aria-label="Go"
                class={cn(
                  'shrink-0 w-11 h-11 rounded-full grid place-items-center border-none cursor-pointer transition-colors duration-ml-base',
                  urlReady.value
                    ? 'text-ml-btn-fg bg-ml-btn hover:bg-ml-btn-hover'
                    : 'text-ml-fg/60 bg-ml-fg/5 hover:bg-ml-fg/9',
                )}
              >
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            </div>
          </form>
        </Tabs.Panel>

        {(['pdf', 'image', 'video', 'html'] as const).map((kind) => {
          const { icon: Icon, prompt, action } = FILES[kind];
          const busy = uploading.value === kind;
          return (
            <Tabs.Panel key={kind} value={kind} tabIndex={-1}>
              {/* One control, edge to edge: the whole field opens the picker,
                  and the pill at its end only says what clicking does. */}
              <button
                type="button"
                aria-label={busy ? 'Uploading…' : action}
                aria-describedby={`lp-hint-${kind}`}
                aria-disabled={busy || undefined}
                onClick={choose}
                class={cn(FIELD_CLS, 'group cursor-pointer border-none text-left', busy && 'cursor-progress')}
                data-dropping={dragging.value ? 'true' : undefined}
              >
                <Icon size={17} class="shrink-0 text-ml-fg/60" aria-hidden="true" />
                <span
                  class={cn(
                    'flex-1 truncate text-body transition-colors',
                    dragging.value ? 'text-ml-fg' : 'text-ml-fg/60',
                  )}
                >
                  {busy ? 'Uploading…' : dragging.value ? 'Release to open it' : prompt}
                </span>
                <span
                  class={cn(
                    'inline-flex h-11 shrink-0 items-center rounded-full bg-ml-btn px-panel text-ui-lg font-medium tracking-ui text-ml-btn-fg transition-[background-color,opacity] duration-ml-base group-hover:bg-ml-btn-hover',
                    busy && 'opacity-50',
                  )}
                >
                  {action}
                </span>
              </button>
            </Tabs.Panel>
          );
        })}
      </div>

      {/* One persistent row, so its entrance plays once rather than on every switch. */}
      <div class={HINT_CLS} style={{ animationDelay: '0.2s' }}>
        {tab === 'website' ? (
          <>
            {/* The narrowest screens need the room for the seeded pin beside the links. */}
            <span class="max-[22rem]:sr-only">Or try one:</span>
            {SUGGESTIONS.map(({ name, url }) => (
              <button
                key={name}
                type="button"
                onClick={() => navigateTo({ url, source: `suggestion_${name.toLowerCase().replace(/\s+/g, '_')}` })}
                class={SUGGESTION_CLS}
              >
                {name}
              </button>
            ))}
          </>
        ) : (
          <>
            <span id={`lp-hint-${tab}`}>{FILES[tab].hint}</span>
            {/* On the narrowest screens the link takes its own row, clear of the seeded pin. */}
            <button
              type="button"
              onClick={() => openSample(tab)}
              class={cn(SUGGESTION_CLS, 'justify-center max-[22rem]:basis-full')}
            >
              {FILES[tab].sample}
            </button>
          </>
        )}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept={FILES[tab === 'website' ? 'pdf' : tab].accept}
        hidden
        onChange={(e) => {
          const file = e.currentTarget.files?.[0];
          // Cleared so picking the same file twice still fires.
          e.currentTarget.value = '';
          if (file) void uploadFile(file);
        }}
      />
    </Tabs.Root>
  );
}
