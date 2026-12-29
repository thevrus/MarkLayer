import { submitBtn } from '@ext/lib/buttons';
import { geist } from '@ext/lib/geist';
import { toast } from '@ext/lib/toasts';
import { useCopyToClipboard } from '@ext/lib/useCopy';
import { displayHost, shareUrl } from '@marklayer/brand/links';
import { cn } from '@marklayer/ui/cn';
import { type Signal, useSignal } from '@preact/signals';
import { Globe, LayoutGrid, Link2, List, Settings2, Trash2 } from 'lucide-preact';
import { DAY_SECONDS, deletionDeadline, type OwnedLink } from '../../shared/accounts';
import { CopyControl } from '../shared';
import { Agents } from './Agents';
import { APP_MEASURE } from './AppBar';
import { FolderBar, FolderDialog, inFilter, MoveMenu } from './Folders';
import { LinkSettings } from './LinkSettings';
import {
  deleteLink,
  folderFilter,
  type ListLayout,
  links,
  linksLoading,
  listLayout,
  releaseLink,
  searchQuery,
  setListLayout,
  user,
} from './session';

/** Where the expiry stops being background information and starts being news. */
const SOON_DAYS = 7;
/** And where it stops being news and becomes the last thing you can do about it. */
const LAST_CALL_DAYS = 1;

/**
 * Emphasis by tone, not by colour. A saturated red on every link inside a week
 * makes the loudest thing on the page the one that is still fine; red is held
 * back for the day the link actually goes.
 */
function expiryTone(days: number | null): string {
  if (days === null) return '';
  if (days <= LAST_CALL_DAYS) return 'font-medium text-(--ds-red-700)';
  if (days <= SOON_DAYS) return 'font-medium text-(--ds-gray-1000)';
  return '';
}

/**
 * Days until the retention cron takes it, or null when nothing is going to. Every
 * row here is claimed by definition — `listAnnotations` selects on `owner_id` —
 * so `owned` is the constant that makes the idle window not apply.
 */
function daysLeft(link: OwnedLink): number | null {
  const deadline = deletionDeadline({ ...link, owned: true });
  return deadline === null ? null : Math.max(0, Math.ceil((deadline - Date.now() / 1000) / DAY_SECONDS));
}

/** The end of the row's meta line: a countdown, or that there is no countdown. */
function expiryText(days: number | null): string {
  if (days === null) return 'No expiry';
  if (days === 0) return 'Expires today';
  return `Expires in ${days} ${days === 1 ? 'day' : 'days'}`;
}

function whenText(seconds: number): string {
  const days = Math.floor((Date.now() / 1000 - seconds) / DAY_SECONDS);
  if (days < 1) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 30) return `${days} days ago`;
  return new Date(seconds * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function hostOf(url: string | null): string {
  if (!url) return 'Untitled';
  return displayHost(url) ?? url;
}

/** The rest of the address. Two links into the same site are otherwise one row twice. */
function pathOf(url: string | null): string {
  if (!url) return '';
  try {
    const { pathname, search } = new URL(url);
    const rest = `${pathname}${search}`;
    return rest === '/' ? '' : rest;
  } catch {
    return '';
  }
}

/** The card the whole page is built from — one hairline, one radius, no shadow. */
const PANEL = 'rounded-xl border border-(--ds-gray-alpha-400) bg-(--ds-background-100)';

/**
 * `geist.actionBtn` pulls 6px off both sides so a lone action lines up with the
 * content above it. In a right-aligned pair that eats the gap between the two
 * labels, so the inner margins are cancelled and only the outer edge keeps one.
 */
const CONFIRM_BTN = 'mx-0 text-(--ds-red-700) hover:bg-(--ds-gray-alpha-100)';
const CONFIRM_LAST = 'mx-0 -mr-bond';

/** 44px on touch, back to the 28px row control from `sm` up. Mirrors `shared.tsx`. */
const ROW_CTL = 'size-11 sm:size-7';

/** Copy, and say so: the flash is the confirmation, and a failed write toasts instead. */
function CopyButton({ id }: { id: string }) {
  const { copied, copy } = useCopyToClipboard({ resetMs: 1600 });
  return (
    <CopyControl
      copied={copied.value}
      onClick={() => copy(shareUrl({ origin: location.origin, kind: 'page', id, ref: 'dash' }))}
      size={14}
      strokeWidth={1.5}
      class={cn(geist.ctlSm, ROW_CTL)}
    />
  );
}

function LinkFacts({ link }: { link: OwnedLink }) {
  const left = daysLeft(link);
  const site = link.site;
  return (
    <>
      <span class="tabular-nums whitespace-nowrap">Opened {whenText(link.lastAccessedAt)}</span>
      <span class="px-bond" aria-hidden="true">
        ·
      </span>
      <span class={cn('tabular-nums whitespace-nowrap', expiryTone(left))}>{expiryText(left)}</span>
      {link.access === 'view' && (
        <>
          <span class="px-bond" aria-hidden="true">
            ·
          </span>
          <span class="whitespace-nowrap">View only</span>
        </>
      )}
      {site && (
        <>
          <span class="px-bond" aria-hidden="true">
            ·
          </span>
          <span class="whitespace-nowrap">
            {site.pageCount} {site.pageCount === 1 ? 'page' : 'pages'}
          </span>
          {site.openCount > 0 && (
            <>
              <span class="px-bond" aria-hidden="true">
                ·
              </span>
              <span class="whitespace-nowrap">{site.openCount} open</span>
            </>
          )}
        </>
      )}
    </>
  );
}

/** The fallback sits underneath, so a missing picture needs no state: the image just hides. */
function Thumbnail({ link }: { link: OwnedLink }) {
  return (
    <div class="relative size-full">
      <div class="flex size-full flex-col items-center justify-center gap-item px-panel text-center text-(--ds-gray-900)">
        <Globe size={22} strokeWidth={1.5} aria-hidden="true" />
        <span class="text-meta max-w-full truncate">{hostOf(link.url)}</span>
      </div>
      <img
        src={`/auth/links/${encodeURIComponent(link.id)}/thumbnail`}
        alt=""
        loading="lazy"
        decoding="async"
        class="absolute inset-0 size-full bg-(--ds-gray-alpha-100) object-cover object-top"
        onError={(event) => {
          event.currentTarget.hidden = true;
        }}
      />
    </div>
  );
}

/** A project row stands for every page in it, so its path is not the row's. */
function LinkTitle({ link }: { link: OwnedLink }) {
  const path = link.site ? '' : pathOf(link.url);
  return (
    <>
      {hostOf(link.url)}
      {path ? <span class="font-normal text-(--ds-gray-900)">{path}</span> : null}
    </>
  );
}

type LinkMode = 'idle' | 'confirming' | 'deleting' | 'settings';

/** The row and the card share one state machine: copy, move, settings, and a two-step remove or delete. */
function LinkActions({ link, mode }: { link: OwnedLink; mode: Signal<LinkMode> }) {
  if (mode.value === 'deleting') return <span class="text-meta text-(--ds-gray-900)">Deleting…</span>;
  if (mode.value === 'confirming') {
    const pages = link.site?.pageCount ?? 1;
    return (
      <>
        <button
          type="button"
          title="Off your list. The link keeps working for anyone who has it."
          class={cn(geist.actionBtn, geist.ctlIdle, 'mx-0')}
          onClick={() => void releaseLink(link.id)}
        >
          {pages > 1 ? `Remove ${pages} pages` : 'Remove'}
        </button>
        <button
          type="button"
          title="Deletes the board and its comments. This cannot be undone."
          class={cn(geist.actionBtn, CONFIRM_BTN)}
          onClick={async () => {
            mode.value = 'deleting';
            if (await deleteLink(link.id)) return;
            mode.value = 'idle';
            toast('Could not delete this link. Try again.', { type: 'error' });
          }}
        >
          {pages > 1 ? `Delete ${pages} pages for everyone` : 'Delete for everyone'}
        </button>
        <button
          type="button"
          class={cn(geist.actionBtn, geist.ctlIdle, CONFIRM_LAST)}
          onClick={() => {
            mode.value = 'idle';
          }}
        >
          Cancel
        </button>
      </>
    );
  }
  return (
    <>
      <CopyButton id={link.id} />
      <MoveMenu link={link} class={cn(geist.ctlSm, geist.ctlIdle, ROW_CTL)} />
      <button
        type="button"
        aria-label="Link settings"
        aria-expanded={mode.value === 'settings'}
        class={cn(
          geist.ctlSm,
          geist.ctlIdle,
          ROW_CTL,
          mode.value === 'settings' && 'bg-(--ds-gray-alpha-100) text-(--ds-gray-1000)',
        )}
        onClick={() => {
          mode.value = mode.value === 'settings' ? 'idle' : 'settings';
        }}
      >
        <Settings2 size={14} strokeWidth={1.5} aria-hidden="true" />
      </button>
      <button
        type="button"
        aria-label="Remove or delete link"
        class={cn(geist.ctlSm, geist.ctlIdle, ROW_CTL, 'hover:text-(--ds-red-700)')}
        onClick={() => {
          mode.value = 'confirming';
        }}
      >
        <Trash2 size={14} strokeWidth={1.5} aria-hidden="true" />
      </button>
    </>
  );
}

function SettingsPanel({ link, mode }: { link: OwnedLink; mode: Signal<LinkMode> }) {
  if (mode.value !== 'settings') return null;
  return (
    <div class="border-t border-(--ds-gray-alpha-400) pt-group">
      <LinkSettings link={link} />
    </div>
  );
}

function LinkRow({ link }: { link: OwnedLink }) {
  const mode = useSignal<LinkMode>('idle');
  return (
    <li class="px-panel py-group transition-colors duration-ml-fast hover:bg-(--ds-gray-alpha-100)">
      {/* `group` sits on the title row, not the <li>: hovering a toggle in the
          settings panel below should not underline the link above it. */}
      <div class="group relative flex items-center gap-group">
        <div class="min-w-0 flex-1">
          {/* The stretched pseudo-element makes the whole row the link, which is
              why the actions beside it are positioned: later in the DOM and also
              positioned, so they stack above the overlay without a z-index. */}
          <a
            href={`/s/${link.id}`}
            class="text-ui tracking-ui block truncate font-medium text-(--ds-gray-1000) no-underline after:absolute after:inset-0 group-hover:underline"
          >
            <LinkTitle link={link} />
          </a>
          {/* Wraps on a narrow screen rather than truncating: the row already
              gives the title the ellipsis, and an expiry cut to "in 89 da…" is
              the one number on the line worth reading. */}
          <p class="text-meta mt-bond text-(--ds-gray-900) sm:truncate">
            <LinkFacts link={link} />
          </p>
        </div>
        <div
          class={cn(
            'relative flex shrink-0 flex-wrap items-center justify-end gap-bond',
            mode.value === 'confirming' && 'max-sm:max-w-1/2',
          )}
        >
          <LinkActions link={link} mode={mode} />
        </div>
      </div>
      <SettingsPanel link={link} mode={mode} />
    </li>
  );
}

/** One to five columns as the screen widens; a card never gets narrower than its thumbnail reads at. */
const LIST_GRID =
  'grid grid-cols-1 gap-group sm:grid-cols-2 sm:gap-panel lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5';

function LinkCard({ link }: { link: OwnedLink }) {
  const mode = useSignal<LinkMode>('idle');
  return (
    <li class={cn(PANEL, 'group relative flex flex-col overflow-hidden')}>
      <a href={`/s/${link.id}`} class="no-underline after:absolute after:inset-0">
        <div class="aspect-[16/10] overflow-hidden border-b border-(--ds-gray-alpha-400) bg-(--ds-gray-alpha-100)">
          <Thumbnail link={link} />
        </div>
        <div class="flex flex-col gap-bond p-panel pb-0">
          <span class="text-ui tracking-ui block truncate font-medium text-(--ds-gray-1000) group-hover:underline">
            <LinkTitle link={link} />
          </span>
          <p class="text-meta leading-body text-(--ds-gray-900)">
            <LinkFacts link={link} />
          </p>
        </div>
      </a>
      <div class="relative z-10 flex flex-col px-panel pt-item pb-panel">
        <div class="flex flex-wrap justify-end gap-bond">
          <LinkActions link={link} mode={mode} />
        </div>
        <SettingsPanel link={link} mode={mode} />
      </div>
    </li>
  );
}

function LayoutToggle() {
  const layout = listLayout.value;
  const options: { value: ListLayout; label: string; Icon: typeof List }[] = [
    { value: 'list', label: 'List view', Icon: List },
    { value: 'grid', label: 'Grid view', Icon: LayoutGrid },
  ];
  return (
    <fieldset aria-label="Layout" class={cn(geist.track, 'm-0 min-w-0 border-0')}>
      {options.map(({ value, label, Icon }) => (
        <button
          key={value}
          type="button"
          aria-label={label}
          aria-pressed={layout === value}
          data-pressed={layout === value ? '' : undefined}
          class={geist.segment}
          onClick={() => setListLayout(value)}
        >
          <Icon size={14} strokeWidth={1.5} aria-hidden="true" />
        </button>
      ))}
    </fieldset>
  );
}

/** Matches only what the row shows: a project row hides its path, so the path cannot match it. */
function matchesQuery({ link, query }: { link: OwnedLink; query: string }): boolean {
  if (!query) return true;
  const path = link.site ? '' : pathOf(link.url);
  return `${hostOf(link.url)}${path}`.toLowerCase().includes(query);
}

/**
 * Three rows of the shape that is coming. The height is pinned to a real row's
 * 71px so the list does not resize under the reader when the data lands, and
 * the widths vary so three identical bars do not read as a repeating pattern.
 */
const SKELETON_ROWS = [
  ['w-40', 'w-56'],
  ['w-56', 'w-48'],
  ['w-32', 'w-52'],
];

function Skeleton() {
  return (
    <ul class={cn(PANEL, 'divide-y divide-(--ds-gray-alpha-400)')}>
      {SKELETON_ROWS.map(([title, meta]) => (
        <li key={title} class="flex h-[71px] animate-pulse flex-col justify-center gap-item px-panel">
          <div class={cn('h-3.5 rounded-sm bg-(--ds-gray-alpha-200)', title)} />
          <div class={cn('h-3 rounded-sm bg-(--ds-gray-alpha-100)', meta)} />
        </li>
      ))}
    </ul>
  );
}

function Empty() {
  return (
    <div class={cn(PANEL, 'flex flex-col items-center gap-item px-section py-band text-center')}>
      <Link2 size={24} strokeWidth={1.5} class="text-(--ds-gray-700)" aria-hidden="true" />
      <span class="text-ui font-medium text-(--ds-gray-1000)">No saved links yet</span>
      <span class="text-meta leading-body max-w-[28rem] text-balance text-(--ds-gray-900)">
        Open a link you made and choose <span class="text-(--ds-gray-1000)">Save to my links</span>, or annotate a page
        to make one.
      </span>
      <a href="/" class={cn(submitBtn, 'mt-panel no-underline')}>
        Annotate a page
      </a>
    </div>
  );
}

export function Dashboard() {
  const account = user.value;
  const all = links.value;
  const filter = folderFilter.value;
  const layout = listLayout.value;
  const query = searchQuery.value;
  const needle = query.trim().toLowerCase();
  const list = all.filter((link) => inFilter({ link, filter }) && matchesQuery({ link, query: needle }));
  const loading = linksLoading.value && all.length === 0;
  return (
    <div class={cn(APP_MEASURE, 'py-region sm:py-module')}>
      {/* Baselines, not centres: the count is a subtitle to the title, and the
          action beside them is a box that centres on its own row instead. */}
      <div class="mb-section flex items-end justify-between gap-panel">
        <div class="flex items-baseline gap-group">
          <h1 class="text-heading tracking-ui font-semibold text-(--ds-gray-1000)">Your links</h1>
          {list.length > 0 && (
            <span class="text-meta tabular-nums text-(--ds-gray-900)">
              {list.length} link{list.length === 1 ? '' : 's'}
            </span>
          )}
        </div>
        {all.length > 0 && (
          <div class="flex items-center gap-item">
            <LayoutToggle />
            <a href="/" class={cn(submitBtn, 'no-underline')}>
              Annotate a page
            </a>
          </div>
        )}
      </div>

      {all.length > 0 && (
        <div class={cn(geist.field, 'mb-panel flex h-11 items-center px-group sm:h-10')}>
          <input
            type="search"
            aria-label="Search links"
            placeholder="Search links"
            value={query}
            onInput={(event) => {
              searchQuery.value = event.currentTarget.value;
            }}
            /* 16px, not the text-ui step: iOS Safari zooms into any focused input below it. */
            class={cn(geist.input, 'w-full text-base')}
          />
        </div>
      )}

      {all.length > 0 && <FolderBar />}

      {loading ? (
        <Skeleton />
      ) : all.length === 0 ? (
        <Empty />
      ) : list.length === 0 ? (
        <div class={cn(PANEL, 'text-meta px-section py-module text-center text-(--ds-gray-900)')}>
          {query.trim() ? (
            'No links match that search.'
          ) : (
            <>
              Nothing here yet. Use <span class="text-(--ds-gray-1000)">Move to folder</span> on a link.
            </>
          )}
        </div>
      ) : (
        <>
          {layout === 'grid' ? (
            <ul class={LIST_GRID}>
              {list.map((link) => (
                <LinkCard key={link.id} link={link} />
              ))}
            </ul>
          ) : (
            <ul class={cn(PANEL, 'divide-y divide-(--ds-gray-alpha-400)')}>
              {list.map((link) => (
                <LinkRow key={link.id} link={link} />
              ))}
            </ul>
          )}
          {/* Said once, at the foot of the list, rather than re-explained on
              every row — which is what the per-row "unless opened" was doing. */}
          <p class="text-meta leading-body mt-group text-(--ds-gray-900)">
            Links you keep here are not deleted. Give one an expiry in its settings if you want it to go, or remove it
            to put it back on the 90-day clock. Deleting one for everyone is immediate; files uploaded to it are cleared
            once unopened for 90 days.
          </p>
        </>
      )}

      <Agents />

      {/* The address, for the reader who lands here from a magic link and wants
          to know which account it signed them into. The bar carries it on wider
          screens; this is the small-screen answer. */}
      {account ? (
        <p class="text-meta mt-region truncate text-(--ds-gray-900) sm:hidden">Signed in as {account.email}</p>
      ) : null}
      <FolderDialog />
    </div>
  );
}
