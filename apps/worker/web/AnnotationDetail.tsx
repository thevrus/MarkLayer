import { AgentFixBanner } from '@ext/components/AgentFixBanner';
import { AttachmentGallery, AttachmentThumbs, ComposerActions, useAttachments } from '@ext/components/AttachmentPicker';
import { Avatar } from '@ext/components/Avatar';
import { CommentMedia } from '@ext/components/CommentMedia';
import { TriageSection } from '@ext/components/CommentTriage';
import { LostAnchorNote } from '@ext/components/LostAnchorNote';
import { MentionText } from '@ext/components/MentionText';
import { MentionTextarea, useMentions } from '@ext/components/MentionTextarea';
import { PriorityBadge } from '@ext/components/PriorityPicker';
import { Reactions } from '@ext/components/Reactions';
import { SuggestionDiff } from '@ext/components/SelectionEdit';
import { SiteLabel } from '@ext/components/SiteSwitch';
import { StatusDot } from '@ext/components/StatusDot';
import { Toggle } from '@ext/components/Toggle';
import { composerCls, textareaBareCls } from '@ext/lib/buttons';
import { replyRequest } from '@ext/lib/checkFix';
import { geist } from '@ext/lib/geist';
import { glass } from '@ext/lib/glass';
import { host } from '@ext/lib/host-config';
import { localUser } from '@ext/lib/identity';
import { getReplies, pushReply, setOpPriority, setOpScope } from '@ext/lib/ops';
import { color } from '@ext/lib/prefs';
import { PRIORITY_LEVELS, PRIORITY_META } from '@ext/lib/priority';
import { fileUrl, uploadFile } from '@ext/lib/share';
import { getCommentStatus, STATUS_LABELS } from '@ext/lib/status-ui';
import { timeAgo } from '@ext/lib/time';
import { copyText, toast } from '@ext/lib/toasts';
import type { AnnotationOp, CommentOp, CommentPriority, DrawOp } from '@ext/lib/types';
import { agentLabel, isAgentAuthored } from '@marklayer/types/agents';
import { canBeSiteWide, isAnchorableOp, isAnnotationOp, isSiteWide, opVideoTime } from '@marklayer/types/ops';
import { videoClock } from '@marklayer/types/text';
import { cn } from '@marklayer/ui/cn';
import { useSignalEffect } from '@preact/signals';
import { ClipboardCopy, Crosshair, Minus } from 'lucide-preact';
import type { ComponentChildren } from 'preact';
import { useRef, useState } from 'preact/hooks';
import { capture } from './analytics';
import { type AnnotationItem, itemAnchor, opBody } from './annotationItems';
import { LabelledField } from './IntegrationFields';
import {
  fileTargets,
  loadIntegrations,
  missingSecrets,
  type ProviderInfo,
  readSecrets,
  saveSecrets,
  stringField,
} from './integrations';
import { API_BASE, annotationId } from './projects';
import { DEVICE_LABELS } from './shared';
import { seekToOp } from './viewer/videoPlayer';
import { viewerLink } from './viewer/viewerLink';
import { isReadonly } from './viewer-state';

/** Local time, spelled out — the detail view has the room the list row does not. */
const stamp = (ts: number) =>
  new Date(ts).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

/** Just the path, so a long share URL doesn't push the rest of the line off the panel. */
function pagePath(url: string): string {
  try {
    const { pathname, search, hash } = new URL(url);
    return `${pathname}${search}${hash}` || '/';
  } catch {
    return url;
  }
}

function Section({ label, children }: { label: string; children: ComponentChildren }) {
  return (
    <div class="px-panel py-group border-b border-(--ds-gray-alpha-400)">
      <span class={cn(geist.sectionLabel, 'block mb-bond')}>{label}</span>
      {children}
    </div>
  );
}

/**
 * Triage as plain facts for a view-only session. The room refuses every write
 * from one, but the local copy still took it, so a reader who pressed a live
 * control saw a status the room never held until the next reload.
 */
function TriageSummary({ op }: { op: AnnotationOp }) {
  const status = getCommentStatus(op);
  const priority = op.priority ?? null;
  const fact = 'flex items-center justify-between gap-group text-ui';
  return (
    <div class="px-panel py-group border-b border-(--ds-gray-alpha-400) flex flex-col gap-item">
      <div class={fact}>
        <span class={geist.sectionLabel}>Status</span>
        <span class="inline-flex items-center gap-bond text-(--ds-gray-1000)">
          <StatusDot status={status} />
          {STATUS_LABELS[status]}
        </span>
      </div>
      {op.assignee && (
        <div class={fact}>
          <span class={geist.sectionLabel}>Assignee</span>
          <span class="text-(--ds-gray-1000) truncate">{op.assignee}</span>
        </div>
      )}
      {priority && (
        <div class={fact}>
          <span class={geist.sectionLabel}>Priority</span>
          <PriorityBadge priority={priority} />
        </div>
      )}
      {isSiteWide(op) && (
        <div class={fact}>
          <span class={geist.sectionLabel}>Scope</span>
          <SiteLabel />
        </div>
      )}
    </div>
  );
}

/** A row of levels, not the composer's click-through cycle: correcting an existing priority shouldn't mean walking past three wrong ones first. */
function PriorityRow({ op }: { op: AnnotationOp }) {
  const current = op.priority ?? null;
  const name = `priority-${op.id}`;
  // Real radios, not buttons wearing role="radio": arrow-key traversal comes free from the platform.
  const option = ({
    value,
    label,
    glyph,
    tint,
  }: {
    value: CommentPriority | null;
    label: string;
    glyph: ComponentChildren;
    /** Absent for "no priority", which has no level colour to carry. */
    tint?: string;
  }) => {
    const on = current === value;
    return (
      <label
        key={label}
        title={label}
        data-pressed={on && !tint ? '' : undefined}
        class={cn(
          geist.segment,
          `has-[:focus-visible]:outline-solid has-[:focus-visible]:outline-2
           has-[:focus-visible]:outline-offset-1 has-[:focus-visible]:outline-(--ds-focus-color)`,
        )}
        style={on && tint ? { color: tint, background: `color-mix(in oklch, ${tint} 16%, transparent)` } : undefined}
      >
        <input
          type="radio"
          name={name}
          class="sr-only"
          checked={on}
          onChange={() => setOpPriority({ opId: op.id, priority: value })}
        />
        {glyph}
        <span class="sr-only">{label}</span>
      </label>
    );
  };

  return (
    <div class="px-panel py-group border-b border-(--ds-gray-alpha-400) flex items-center justify-between gap-group">
      <span class={geist.sectionLabel}>Priority</span>
      <div class={geist.track} role="radiogroup" aria-label="Priority">
        {option({
          value: null,
          label: 'No priority',
          glyph: <Minus size={14} strokeWidth={2.25} aria-hidden="true" />,
        })}
        {PRIORITY_LEVELS.map((level) => {
          const meta = PRIORITY_META[level];
          return option({
            value: level,
            label: `${meta.label} priority`,
            glyph: <meta.Icon size={14} strokeWidth={2.25} aria-hidden="true" />,
            tint: meta.color,
          });
        })}
      </div>
    </div>
  );
}

/** Whether a comment follows its element to the project's other pages. Offered only where it could. */
function ScopeRow({ op }: { op: AnnotationOp }) {
  if (!host.capabilities.siteScope() || !canBeSiteWide(op)) return null;
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: Base UI renders the switch as a button inside the label.
    <label class="px-panel py-group border-b border-(--ds-gray-alpha-400) flex items-center justify-between gap-group">
      <span class="flex flex-col gap-bond">
        <span class={geist.sectionLabel}>Site-wide</span>
        <span class="text-meta text-(--ds-gray-900)">Shows on every page that has this element</span>
      </span>
      <Toggle
        size="sm"
        checked={isSiteWide(op)}
        onChange={(on) => setOpScope({ opId: op.id, scope: on ? 'site' : 'page' })}
      />
    </label>
  );
}

/**
 * Where and on what the annotation was made — the question a reviewer asks first
 * about a bug report, and the one the list row has no width to answer.
 */
function ContextSection({ op }: { op: DrawOp }) {
  const meta = op.tool === 'comment' ? op.meta : undefined;
  const viewport = meta?.viewport ?? op.captureViewport;
  const env: string[] = [];
  if (meta?.browser) env.push(meta.browser);
  if (meta?.os) env.push(meta.os);
  if (op.device) env.push(DEVICE_LABELS[op.device]);
  if (viewport) env.push(`${Math.round(viewport.width)} × ${Math.round(viewport.height)}`);
  const selector = isAnchorableOp(op) ? op.target?.selector : undefined;
  if (!meta?.url && !env.length && !selector) return null;

  return (
    <Section label="Context">
      {meta?.url && (
        <p class="text-ui text-(--ds-gray-1000) m-0 truncate" title={meta.url}>
          {pagePath(meta.url)}
        </p>
      )}
      {env.length > 0 && <p class="text-meta text-(--ds-gray-900) m-0 mt-bond tabular-nums">{env.join(' · ')}</p>}
      {selector && (
        <p class="text-meta text-(--ds-gray-900) m-0 mt-bond font-mono truncate" title={selector}>
          {selector}
        </p>
      )}
    </Section>
  );
}

/** The page's recent errors at the moment of the comment: real log text, so it is set in mono. */
function PageErrorsSection({ op }: { op: DrawOp }) {
  const errors = op.tool === 'comment' ? op.meta?.errors : undefined;
  if (!errors?.length) return null;

  return (
    <div class="px-panel py-group border-b border-(--ds-gray-alpha-400)">
      <details>
        <summary class={cn(geist.sectionLabel, 'cursor-pointer')}>
          {errors.length} page {errors.length === 1 ? 'error' : 'errors'}
        </summary>
        <ul class="m-0 mt-item p-0 list-none flex flex-col gap-item">
          {errors.map((err) => (
            <li key={`${err.at}-${err.message}`} class="font-mono text-meta text-(--ds-gray-1000) wrap-break-word">
              {err.message}
              {err.source && (
                <span class="block text-(--ds-gray-900) truncate" title={err.source}>
                  {err.source}
                  {err.line ? `:${err.line}` : ''}
                </span>
              )}
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}

function Replies({ op }: { op: { id: string; x: number; y: number } }) {
  const [replying, setReplying] = useState(false);
  const replyRef = useRef<HTMLTextAreaElement>(null);
  const { mentionProps, mentions } = useMentions();
  const replies = getReplies(op.id);
  const attachments = useAttachments({ upload: uploadFile });

  // "Not fixed" asks for this box by thread id.
  useSignalEffect(() => {
    if (replyRequest.value !== op.id) return;
    replyRequest.value = null;
    setReplying(true);
    setTimeout(() => replyRef.current?.focus(), 50);
  });

  const submit = () => {
    const text = replyRef.current?.value.trim();
    if (!text || attachments.uploading) return;
    pushReply({ parent: op, text, mentions: mentions(), attachments: attachments.ids });
    capture('reply_submitted', { chars: text.length, has_attachment: attachments.ids.length > 0 });
    if (replyRef.current) replyRef.current.value = '';
    attachments.reset();
    setReplying(false);
  };

  return (
    <div class="px-panel py-group">
      {replies.length > 0 && (
        <span class={cn(geist.sectionLabel, 'block mb-bond')}>
          {replies.length} {replies.length === 1 ? 'reply' : 'replies'}
        </span>
      )}
      {replies.map((reply) => {
        const agent = isAgentAuthored(reply) ? reply.author : undefined;
        return (
          <div key={reply.id} class="flex gap-item py-item">
            <Avatar
              name={reply.author || '?'}
              uid={reply.authorId}
              color={reply.color}
              agent={agent}
              size="sm"
              style={{ marginTop: 4 }}
            />
            <div class="flex-1 min-w-0">
              <div class="flex items-center gap-item">
                <span class="text-meta text-(--ds-gray-1000) font-semibold truncate">
                  {agent ? agentLabel(agent) : reply.author || 'Anonymous'}
                </span>
                <span class="text-meta text-(--ds-gray-900) tabular-nums">{timeAgo(reply.ts)}</span>
              </div>
              <p
                class="text-ui text-(--ds-gray-1000) leading-relaxed m-0 mt-bond"
                style={{ wordBreak: 'break-word', whiteSpace: 'pre-wrap' }}
              >
                <MentionText text={reply.text} mentions={reply.mentions} />
              </p>
              {reply.attachments && <AttachmentGallery ids={reply.attachments} resolveUrl={fileUrl} />}
              <Reactions class="mt-item" opId={reply.id} reactions={reply.reactions} />
            </div>
          </div>
        );
      })}

      {isReadonly.value ? null : replying ? (
        <div class="flex gap-item mt-bond">
          <Avatar name={localUser.name} uid={localUser.id} color={color.value} size="sm" style={{ marginTop: 8 }} />
          <div class="flex-1">
            <div class={composerCls}>
              <MentionTextarea
                name="reply"
                taRef={replyRef}
                {...mentionProps}
                placeholder="Write a reply…"
                rows={1}
                class={cn(textareaBareCls, glass.font, 'w-full min-h-7 max-h-100 px-group pt-item')}
                style={{ fieldSizing: 'content', boxSizing: 'border-box' }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    submit();
                  } else if (e.key === 'Escape') {
                    // Closes the composer only — the panel's own Escape still steps
                    // back to the list, so this stops here rather than bubbling.
                    e.preventDefault();
                    e.stopPropagation();
                    setReplying(false);
                  }
                }}
                onPaste={(e) => attachments.onPaste(e)}
              />
              <AttachmentThumbs attachments={attachments} resolveUrl={fileUrl} class="px-group" />
              <ComposerActions attachments={attachments} onCancel={() => setReplying(false)} onSubmit={submit} />
            </div>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => {
            setReplying(true);
            setTimeout(() => replyRef.current?.focus(), 50);
          }}
          class={cn(
            geist.field,
            'w-full flex items-center px-group mt-bond text-left text-ui text-(--ds-gray-700) cursor-text',
            'hover:border-(--ds-gray-700)',
          )}
        >
          Reply…
        </button>
      )}
    </div>
  );
}

/** Its own component, so anchors moving re-render this and not the comment above it. */
function LostNote({ op }: { op: CommentOp }) {
  const { lost, hidden } = viewerLink.resolved.value.get(op.id) ?? {};
  return lost || hidden ? <LostAnchorNote op={op} hidden={hidden} class="mt-item" /> : null;
}

/** The body of the annotation, in whatever shape its tool actually produced. */
function DetailBody({ item }: { item: AnnotationItem }) {
  if (item.kind === 'comment') {
    return (
      <>
        <p
          class="text-body text-(--ds-gray-1000) leading-body m-0"
          style={{ wordBreak: 'break-word', whiteSpace: 'pre-wrap' }}
        >
          <MentionText text={item.op.text} mentions={item.op.mentions} />
        </p>
        <CommentMedia op={item.op} resolveUrl={fileUrl} />
        <LostNote op={item.op} />
      </>
    );
  }

  if (item.kind === 'text') {
    return (
      <p class="text-body leading-body m-0" style={{ color: item.op.color, wordBreak: 'break-word' }}>
        {item.op.text}
      </p>
    );
  }

  if (item.kind === 'area') {
    const { op } = item;
    return (
      <>
        {op.comment ? (
          <p
            class="text-body text-(--ds-gray-1000) leading-body m-0"
            style={{ wordBreak: 'break-word', whiteSpace: 'pre-wrap' }}
          >
            <MentionText text={op.comment} mentions={op.mentions} />
          </p>
        ) : (
          <p class="text-ui text-(--ds-gray-900) m-0">No comment on this area.</p>
        )}
        <p class="text-meta text-(--ds-gray-900) m-0 mt-item tabular-nums">
          {Math.round(Math.abs(op.endX - op.startX))} × {Math.round(Math.abs(op.endY - op.startY))} px
        </p>
        {op.attachments && <AttachmentGallery ids={op.attachments} resolveUrl={fileUrl} />}
      </>
    );
  }

  if (item.kind === 'inspect') {
    return (
      <p class="text-body text-(--ds-gray-1000) leading-body m-0" style={{ wordBreak: 'break-word' }}>
        {opBody(item.op)}
      </p>
    );
  }

  const { op } = item;
  return (
    <>
      {op.suggestion ? (
        <>
          <SuggestionDiff text={op.text} suggestion={op.suggestion} />
          <button
            type="button"
            onClick={() => copyText(op.suggestion ?? '', 'Replacement copied')}
            class={cn(
              geist.field,
              'w-full flex items-center justify-center gap-bond mt-group px-group',
              'text-ui font-medium text-(--ds-gray-1000) cursor-pointer',
              'hover:bg-(--ds-gray-alpha-100) hover:border-(--ds-gray-700)',
            )}
          >
            <ClipboardCopy size={14} strokeWidth={1.75} aria-hidden="true" />
            Copy replacement
          </button>
        </>
      ) : (
        <p class="text-body text-(--ds-gray-1000) leading-body m-0" style={{ wordBreak: 'break-word' }}>
          "{op.text}"
        </p>
      )}
      {op.comment && (
        <p
          class="text-ui text-(--ds-gray-900) leading-relaxed m-0 mt-item"
          style={{ wordBreak: 'break-word', whiteSpace: 'pre-wrap' }}
        >
          <MentionText text={op.comment} mentions={op.mentions} />
        </p>
      )}
    </>
  );
}

/**
 * File this one annotation into an issue tracker.
 *
 * Only ever on request, and only ever this annotation. Chat destinations get
 * every batch automatically because a message is cheap; an issue is not, and a
 * tracker that opens one per comment is a tracker somebody disconnects by
 * Friday. So the room's trackers appear here and nowhere else.
 *
 * Absent rather than disabled when no tracker is connected: a dead button in
 * every thread, on the majority of rooms that will never connect one, is worse
 * than the feature being discoverable where it is configured.
 */
function FileRow({ op }: { op: { id: string; x: number; y: number } }) {
  const targets = fileTargets.value;
  const [filing, setFiling] = useState('');
  /** The destination waiting on a token from this browser, if any. */
  const [asking, setAsking] = useState<ProviderInfo | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});

  useSignalEffect(() => {
    const id = annotationId.value;
    if (id) void loadIntegrations({ id });
  });

  // One read of this browser's storage per render, not one per call site: it
  // drives the form, the Enter guard and the submit button alike.
  const asked = asking ? missingSecrets(asking) : [];

  if (targets.length === 0) return null;

  const file = async ({ target, secrets }: { target: ProviderInfo; secrets: Record<string, string> }) => {
    const id = annotationId.value;
    if (!id || filing) return;
    setFiling(target.id);
    try {
      const res = await fetch(`${API_BASE}${id}/annotations/${encodeURIComponent(op.id)}/push`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // The token rides this one request and is stored nowhere on the server.
        body: JSON.stringify({ provider: target.id, secrets }),
      });
      const body: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        // The API names the reason, and the reason is the whole point of this
        // route: a rejected token and an unreachable host need different fixes.
        toast(stringField(body, 'error') ?? `Could not file in ${target.label}`, { type: 'error', duration: 4500 });
        return;
      }
      // Kept only once it has actually worked, so a typo is not remembered.
      saveSecrets({ provider: target, values: secrets });
      setAsking(null);
      setDraft({});
      const url = stringField(body, 'url');
      // Into the thread, not only a toast. Everyone in the room needs to be able
      // to find the issue tomorrow, and an agent reading over MCP sees it too.
      pushReply({ parent: op, text: url ? `Filed in ${target.label}: ${url}` : `Filed in ${target.label}.` });
      // Not captured here: the push route already records `annotation_filed`,
      // and it is the emitter that cannot be blocked or missed on a slow tab.
      toast(`Filed in ${target.label}`, { type: 'success' });
    } catch {
      toast(`Could not reach ${target.label}`, { type: 'error', duration: 4500 });
    } finally {
      setFiling('');
    }
  };

  /** Straight through when this browser already holds the token; ask if not. */
  const start = (target: ProviderInfo) => {
    if (missingSecrets(target).length === 0) {
      // Close a form opened for a different destination, rather than leaving it
      // standing under an action that has already happened.
      setAsking(null);
      void file({ target, secrets: readSecrets(target) });
      return;
    }
    setDraft({});
    setAsking(asking?.id === target.id ? null : target);
  };

  const submitAsked = () => {
    if (!asking) return;
    const secrets = { ...readSecrets(asking), ...draft };
    if (asked.some((f) => !secrets[f.name]?.trim())) return;
    void file({ target: asking, secrets });
  };

  return (
    <Section label="File as an issue">
      {/* The section label carries the verb, so each button is just the
          destination — three of them read at 340px, "File in GitHub" ×3 do not. */}
      <div class="flex flex-wrap gap-bond">
        {targets.map((target) => (
          <button
            key={target.id}
            type="button"
            disabled={filing !== ''}
            aria-expanded={asking?.id === target.id}
            onClick={() => start(target)}
            class={cn(geist.actionBtn, geist.ctlIdle, 'mx-0')}
          >
            {filing === target.id ? 'Filing…' : target.label}
          </button>
        ))}
      </div>

      {/* Asked for here, once per browser, because the room deliberately does
          not keep it. Said plainly rather than left to look like a bug. */}
      {asking && (
        <div class="mt-item flex flex-col gap-item">
          {asked.map((field) => (
            <LabelledField
              key={field.name}
              id={`file-${asking.id}-${field.name}`}
              field={field}
              label={`${asking.label} ${field.label.toLowerCase()}`}
              value={draft[field.name] ?? ''}
              onInput={(name, v) => setDraft((prev) => ({ ...prev, [name]: v }))}
              onEnter={submitAsked}
            />
          ))}
          <p class="m-0 text-meta leading-snug text-(--ds-gray-900)">
            Kept in this browser only, never in the shared room.
          </p>
          <div class="flex justify-end">
            <button
              type="button"
              disabled={filing !== ''}
              onClick={submitAsked}
              class={cn(geist.actionBtn, geist.ctlIdle, 'mx-0')}
            >
              {filing === asking.id ? 'Filing…' : `File in ${asking.label}`}
            </button>
          </div>
        </div>
      )}
    </Section>
  );
}

/**
 * One annotation on its own, stepped through with the header's counter. The list
 * answers "what is there"; this answers "what do I do about this one", which is
 * why triage, context and replies live here and not in a 340px-wide row.
 */
export function AnnotationDetail({ item, onScrollTo }: { item: AnnotationItem; onScrollTo: (y: number) => void }) {
  const { op } = item;
  const annotation = isAnnotationOp(op) ? op : null;
  const author = 'author' in op ? op.author : undefined;
  const agent = 'assignedAgent' in op && isAgentAuthored(op) ? op.author : undefined;
  const ts = 'ts' in op ? op.ts : undefined;
  const videoTime = opVideoTime(op);
  const anchor = itemAnchor(item);

  return (
    <div class="flex-1 overflow-y-auto overscroll-contain">
      <div class="px-panel py-group border-b border-(--ds-gray-alpha-400)">
        <div class="flex items-center gap-item mb-item">
          {item.kind === 'comment' ? (
            <div
              class="w-6 h-6 rounded-full text-white text-meta font-medium tabular-nums grid place-items-center shrink-0
                     shadow-[inset_0_1px_0_oklch(1_0_0/0.15)]"
              style={{ background: op.color }}
            >
              {item.op.num}
            </div>
          ) : (
            <Avatar name={author || '?'} uid={op.authorId} color={op.color} agent={agent} />
          )}
          <div class="min-w-0 flex-1">
            <span class="text-ui text-(--ds-gray-1000) font-semibold block truncate">
              {agent ? agentLabel(agent) : author || 'Anonymous'}
            </span>
            {ts !== undefined && (
              <span class="text-meta text-(--ds-gray-900) block">
                {videoTime !== undefined && `At ${videoClock(videoTime)} · `}
                {stamp(ts)}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              seekToOp(op);
              onScrollTo(anchor.y);
              capture('annotation_located', { tool: item.kind });
            }}
            title="Scroll the page to this annotation"
            class={cn(geist.ctlSm, geist.ctlIdle)}
          >
            <Crosshair size={15} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
        <DetailBody item={item} />
        {item.kind !== 'text' && <Reactions class="mt-group" opId={item.op.id} reactions={item.op.reactions} />}
      </div>

      {annotation &&
        (isReadonly.value ? (
          <TriageSummary op={annotation} />
        ) : (
          <>
            <TriageSection
              opId={annotation.id}
              status={getCommentStatus(annotation)}
              assignee={annotation.assignee ?? null}
              class="px-panel py-group border-b border-(--ds-gray-alpha-400)"
            />
            <PriorityRow op={annotation} />
            <ScopeRow op={annotation} />
            <FileRow op={{ id: annotation.id, x: anchor.x, y: anchor.y }} />
          </>
        ))}

      <ContextSection op={op} />
      <PageErrorsSection op={op} />

      {/* Every annotation that owns triage owns a thread, so a selection or an
          area takes replies on the same terms a comment does — anchored to the
          point the row already scrolls to. */}
      {item.kind === 'comment' && <AgentFixBanner op={item.op} />}

      {annotation && <Replies op={{ id: annotation.id, x: anchor.x, y: anchor.y }} />}
    </div>
  );
}
