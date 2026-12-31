import { operations } from '@ext/lib/ops';
import { pageErrors } from '@ext/lib/page-errors';
import { peers } from '@ext/lib/presence';
import { wsSend } from '@ext/lib/realtime';
import { uploadFile } from '@ext/lib/share';
import { toast as showToast } from '@ext/lib/toasts';
import type { DrawOp } from '@ext/lib/types';
import { MAX_PAGES_PER_PROJECT } from '@marklayer/brand';
import { DEFAULT_WIDTH, uploadPath } from '@marklayer/brand/links';
import { postBody, postJson } from '@marklayer/types/http';
import { parseFetchableUrl } from '@marklayer/types/net';
import { transcribeResponseSchema } from '@marklayer/types/uploads';
import { batch, computed, signal } from '@preact/signals';
import { nanoid } from 'nanoid';
import { CLAUDE_APP_ADVICE, isClaudeAppUrl } from '../shared/claude-app';
import { isRestrictedUrl, RESTRICTED_SITE_MESSAGE } from '../shared/restricted-hosts';
import { unwrapSafeLink } from '../shared/safe-link';
import { capture } from './analytics';
import { findPageIndex, normalizePageUrl, siteCommentsFor } from './pageMatch';
import { iframeScrollY } from './viewer-state';

export type UploadKind = 'pdf' | 'image' | 'video' | 'html';
/** What analytics calls an upload. A zip rides the HTML tab but is counted as its own kind. */
export type OpenedKind = UploadKind | 'zip';

export interface ProjectPage {
  id: string;
  url: string | null;
  width: number | null;
  /** Cached ops fetched on initial project load — used for combined export. Stale once user switches pages. */
  ops: DrawOp[];
}

export const API_BASE = '/api/';

/** Project (multi-page) state. `projectId` is null when viewing a single-page share. */
export const projectId = signal<string | null>(null);
export const projectPages = signal<ProjectPage[]>([]);
export const currentPageIdx = signal(0);
/** True while the project is loading or a page is being added. */
export const projectLoading = signal(false);

/**
 * Site-wide comments from the project's other pages. Read from each page's cached ops, so one a
 * peer leaves elsewhere while this page is open arrives with the next load, not live.
 */
export const siteComments = computed(() =>
  projectId.value ? siteCommentsFor({ pages: projectPages.value, current: currentPageIdx.value }) : [],
);

/** Single-page share state — set when on `/s/:id`. */
export const annotationId = signal('');
export const pageUrl = signal('');
export const originalWidth = signal(0);

/** Fetch a project's page list + ops. Returns null on failure. */
async function loadProject(
  id: string,
): Promise<{ pages: ProjectPage[]; createdAt: number | null; expiresAt: number | null } | null> {
  try {
    const res = await fetch(`${API_BASE}p/${id}`);
    if (!res.ok) return null;
    const json = await res.json<{
      pages: { id: string; ops: DrawOp[]; url: string | null; width: number | null }[];
      createdAt: number | null;
      expiresAt: number | null;
    }>();
    return {
      pages: json.pages.map((p) => ({ id: p.id, url: p.url, width: p.width, ops: p.ops })),
      createdAt: json.createdAt,
      expiresAt: json.expiresAt,
    };
  } catch {
    return null;
  }
}

async function saveProject(id: string, pageIds: string[]): Promise<boolean> {
  const res = await postJson(`${API_BASE}p/${id}`, { pageIds });
  return res?.ok ?? false;
}

/** Recorded camera and screen clips; `kind=video` keeps the server from storing them as audio. */
export const uploadVideo = (file: File | Blob): Promise<string | null> => uploadFile(file, { kind: 'video' });

/** A video note's transcript, cut from the audio track recorded beside it, which goes up in the call itself. */
export async function transcribeVideo({ id, audio }: { id: string; audio: Blob }): Promise<string | null> {
  const res = await postBody(`${uploadPath(id)}/transcribe`, audio, audio.type || 'application/octet-stream');
  if (!res?.ok) return null;
  const parsed = transcribeResponseSchema.safeParse(await res.json());
  return parsed.success ? parsed.data.text : null;
}

/** Writes a room's row. The one place that names what a row is made of. */
export async function saveRoom({
  id,
  ops,
  url,
  width,
}: {
  id: string;
  ops: DrawOp[];
  url: string;
  width: number;
}): Promise<boolean> {
  const res = await postJson(`${API_BASE}${id}`, { ops, url, width });
  return res?.ok ?? false;
}

// An empty room opens at least desktop-wide: a narrow first window would lock every reviewer into its mobile
// layout. Rooms saved with marks keep the width they were drawn at.
const newRoomWidth = () => Math.max(DEFAULT_WIDTH, window.innerWidth);

async function createAnnotationFor(url: string): Promise<string | null> {
  const id = nanoid();
  return (await saveRoom({ id, ops: [], url, width: newRoomWidth() })) ? id : null;
}

/** A typed address as a fetchable URL: `example.com` means https, and an Outlook Safe Link means its target. */
export const withScheme = (url: string): string => unwrapSafeLink(/^https?:\/\//i.test(url) ? url : `https://${url}`);

/** One hostname label: letters, digits and hyphens, never leading or trailing a hyphen. */
const HOST_LABEL = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i;

/**
 * A typed address worth opening, or null. The shared gate alone passes junk the URL
 * parser accepts as an opaque host (`https://......` parses), so the hostname also
 * has to look like one: dotted labels, or an address literal the gate already cleared.
 */
export function inputPageUrl(raw: string): string | null {
  const text = raw.trim();
  if (!text) return null;
  const candidate = withScheme(text);
  const parsed = parseFetchableUrl(candidate);
  if (!parsed.ok) return null;
  const { hostname } = parsed.url;
  // A bracketed IPv6 literal the shared gate already cleared (private ranges refused there).
  if (hostname.startsWith('[')) return candidate;
  // One trailing dot is the same host (`example.com.`), not an empty label.
  const labels = (hostname.endsWith('.') ? hostname.slice(0, -1) : hostname).split('.');
  const isAddress = labels.length === 4 && labels.every((label) => /^\d+$/.test(label));
  if (!isAddress && (labels.length < 2 || !labels.every((label) => HOST_LABEL.test(label)))) return null;
  return candidate;
}

/** `inputPageUrl` for a submit: junk says so in a toast, an empty field stays quiet. */
export function submittedPageUrl(raw: string): string | null {
  const url = inputPageUrl(raw);
  if (!url && raw.trim()) showToast('That does not look like a website address', { type: 'error' });
  return url;
}

/** The page list with the open page's cached ops brought up to date, before leaving it or rewriting the list. */
const pagesWithLiveOps = () =>
  projectPages.value.map((p, j) => (j === currentPageIdx.value ? { ...p, ops: [...operations.value] } : p));

/**
 * The one transition onto a project page: everything that belongs to the page on
 * screen moves here together. Cached ops are copied so later mutations on either
 * page can't bleed across. Render state follows `pageUrl` in `useRenderOutcome`.
 */
function activatePage(i: number) {
  const page = projectPages.value[i];
  if (!page) return;
  // Still on the old room's socket: anyone following us there comes along.
  if (annotationId.value && annotationId.value !== page.id) wsSend.value?.({ type: 'moved', page: page.id });
  batch(() => {
    currentPageIdx.value = i;
    if (annotationId.value === page.id) return;
    annotationId.value = page.id;
    pageUrl.value = page.url ?? '';
    originalWidth.value = page.width ?? 0;
    operations.value = [...page.ops];
    iframeScrollY.value = 0;
    peers.value = new Map();
    // Only a proxied HTML page ever reports again, so an upload would keep the last page's errors.
    pageErrors.value = [];
  });
  const url = new URL(location.href);
  if (i === 0) url.searchParams.delete('page');
  else url.searchParams.set('page', String(i));
  history.replaceState(null, '', url);
}

/** Show another page of the open project, keeping the live ops of the one being left. */
export function switchPage(i: number) {
  if (i === currentPageIdx.value) return;
  projectPages.value = pagesWithLiveOps();
  activatePage(i);
}

/** Show the page a followed peer moved to, re-reading the project when they added it after our load. */
export async function followToPage({
  pageId,
  stillWanted,
}: {
  pageId: string;
  /** Re-checked after the reload, so breaking away mid-fetch is not overruled. */
  stillWanted: () => boolean;
}): Promise<boolean> {
  if (!projectPages.value.some((p) => p.id === pageId)) {
    const pid = projectId.value;
    const data = pid ? await loadProject(pid) : null;
    if (!data || !stillWanted()) return false;
    const live = pagesWithLiveOps();
    const pages = data.pages.map((p) => live.find((l) => l.id === p.id) ?? p);
    batch(() => {
      projectPages.value = pages;
      // -1 when someone removed the page on screen, so its live ops are cached nowhere.
      currentPageIdx.value = pages.findIndex((p) => p.id === annotationId.value);
    });
  }
  const i = projectPages.value.findIndex((p) => p.id === pageId);
  if (i === -1) return false;
  if (annotationId.value !== pageId) {
    projectPages.value = pagesWithLiveOps();
    activatePage(i);
  }
  return true;
}

/** Load `/p/:id` and show the page its URL selected. */
export async function openProject(pid: string) {
  projectLoading.value = true;
  const data = await loadProject(pid);
  projectLoading.value = false;
  if (!data) {
    showToast('Project not found or expired', { type: 'error', duration: 4000 });
    return;
  }
  projectPages.value = data.pages;
  activatePage(Math.max(0, Math.min(currentPageIdx.value, data.pages.length - 1)));
}

/** Drop a page from the open project, staying on the same page or shifting left when it was the active one. */
export async function removeProjectPage(i: number): Promise<boolean> {
  const pid = projectId.value;
  if (!pid) return false;
  const idx = currentPageIdx.value;
  projectLoading.value = true;
  const next = pagesWithLiveOps().filter((_, j) => j !== i);
  projectPages.value = next;
  activatePage(i < idx ? idx - 1 : i === idx ? Math.min(idx, next.length - 1) : idx);
  const ok = await saveProject(
    pid,
    next.map((p) => p.id),
  );
  projectLoading.value = false;
  return ok;
}

/** Toasts and reports a URL the proxy will refuse, before a room is ever created for it. */
function refuseRestricted({ url, source }: { url: string; source: string }): boolean {
  if (!isRestrictedUrl(url)) return false;
  capture('page_open_refused', { reason: 'restricted-site', source });
  showToast(RESTRICTED_SITE_MESSAGE, { type: 'error', duration: 8000 });
  return true;
}

/** Append `url` to the open project and show it, or show the page that already has it. Null on failure. */
export async function addProjectPage(url: string): Promise<'added' | 'existing' | null> {
  const pid = projectId.value;
  if (!pid || projectLoading.value) return null;
  if (refuseRestricted({ url, source: 'project_tabs' })) return null;
  // The same page twice would split its annotations across two rooms.
  const existing = findPageIndex({ pages: projectPages.value, url });
  if (existing !== -1) {
    switchPage(existing);
    return 'existing';
  }
  // The server refuses a 51st page with a 400; refusing here keeps the room that
  // would be created for it from being orphaned by the refused save.
  if (projectPages.value.length >= MAX_PAGES_PER_PROJECT) {
    capture('page_open_failed', { mode: 'project_page', step: 'project_full' });
    showToast(`A project can hold ${MAX_PAGES_PER_PROJECT} pages`, { type: 'error' });
    return null;
  }
  projectLoading.value = true;
  const newPageId = await createAnnotationFor(url);
  if (!newPageId) {
    projectLoading.value = false;
    capture('page_open_failed', { mode: 'project_page', step: 'create_page' });
    showToast('Failed to add page', { type: 'error' });
    return null;
  }
  const next: ProjectPage[] = [...pagesWithLiveOps(), { id: newPageId, url, width: newRoomWidth(), ops: [] }];
  projectPages.value = next;
  const ok = await saveProject(
    pid,
    next.map((p) => p.id),
  );
  projectLoading.value = false;
  if (!ok) {
    capture('page_open_failed', { mode: 'project_page', step: 'save_project' });
    showToast('Failed to save project', { type: 'error' });
    return null;
  }
  switchPage(next.length - 1);
  return 'added';
}

/**
 * Navigate to a new URL.
 * - In project mode (`/p/:id`): append a new page to the project and switch to it (no full reload).
 * - In single-share mode (`/s/:id`): convert to a project bundling the current + new page, redirect to `/p/:projectId`.
 * - On landing (no context): create a fresh `/s/:id` share for the new URL.
 */
export async function navigateTo({
  url,
  source = 'viewer',
  kind,
  board = { ops: [], width: newRoomWidth() },
}: {
  url: string;
  source?: string;
  kind?: OpenedKind;
  /** What a fresh share opens with. Read only on the landing: a sample arrives already commented on. */
  board?: { ops: DrawOp[]; width: number };
}) {
  if (isClaudeAppUrl(url)) {
    capture('page_open_refused', { reason: 'claude-app', source });
    showToast(`Claude artifacts only open inside claude.ai. ${CLAUDE_APP_ADVICE}`, { type: 'error', duration: 8000 });
    return;
  }
  if (refuseRestricted({ url, source })) return;
  const pid = projectId.value;
  const currentUrl = pageUrl.value;
  if (!pid && currentUrl && normalizePageUrl(currentUrl) === normalizePageUrl(url)) {
    showToast('That page is already open', { type: 'info' });
    return;
  }
  // Which of the three shapes a session takes — a first page, a second page that
  // promotes a share into a project, another page on an existing project — and
  // what asked for it. Counted here because this is where every entry point lands.
  capture('page_opened', { mode: pid ? 'project_page' : annotationId.value ? 'promoted' : 'new', source, kind });
  if (pid) {
    await addProjectPage(url);
    return;
  }

  // Single-share mode: promote into a project bundling current + new
  const currentId = annotationId.value;
  if (currentId && currentUrl) {
    projectLoading.value = true;
    // Best-effort flush of current ops so the project's first page has them on first read
    await saveRoom({
      id: currentId,
      ops: operations.value,
      url: currentUrl,
      width: originalWidth.value || window.innerWidth,
    });
    const newPageId = await createAnnotationFor(url);
    if (!newPageId) {
      projectLoading.value = false;
      capture('page_open_failed', { mode: 'promoted', step: 'create_page' });
      showToast('Failed to add page', { type: 'error' });
      return;
    }
    const newProjectId = nanoid();
    const ok = await saveProject(newProjectId, [currentId, newPageId]);
    if (!ok) {
      projectLoading.value = false;
      capture('page_open_failed', { mode: 'promoted', step: 'save_project' });
      showToast('Failed to create project', { type: 'error' });
      return;
    }
    location.href = `/p/${newProjectId}?page=1`;
    return;
  }

  // Landing fallback: fresh single-page share
  const id = nanoid();
  if (!(await saveRoom({ id, ...board, url }))) {
    // Instrumented like the other two modes, so a drop at the top of the funnel
    // is a number rather than a mystery. The redirect still runs: the viewer
    // re-creates the row on save, and stranding someone on the landing page is worse.
    capture('page_open_failed', { mode: 'new', step: 'create_page' });
  }
  location.href = `/s/${id}?from=${encodeURIComponent(source)}`;
}
