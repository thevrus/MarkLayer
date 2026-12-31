import { agentLabel, isAgentAuthored } from '@marklayer/types/agents';
import { type CommentRegion, canBeSiteWide, isClosed, isSiteWide, type Point } from '@marklayer/types/ops';
import { cn } from '@marklayer/ui/cn';
import { Check, CheckCheck, Globe, HelpCircle, Loader2 } from 'lucide-preact';
import type { CSSProperties } from 'preact';
import { AgentMark } from '../lib/agents';
import { CardHold, useHoldLatch } from '../lib/card-hold';
import { flashRing } from '../lib/checkFix';
import { openContextMenu } from '../lib/context-menu';
import { geist } from '../lib/geist';
import { glass } from '../lib/glass';
import { host } from '../lib/host-config';
import { deleteOp, getReplies, setOpScope, setOpStatus } from '../lib/ops';
import { canMovePin, usePinDrag } from '../lib/pin-drag';
import { type ParsedInspectorComment, parseInspectorComment } from '../lib/selector';
import { canTriage } from '../lib/session-rights';
import { getCommentStatus, STATUS_LABELS, STATUS_STYLES } from '../lib/status-ui';
import { copyText } from '../lib/toasts';
import type { CommentOp } from '../lib/types';
import { AgentFixBanner } from './AgentFixBanner';
import { CommentMedia } from './CommentMedia';
import { TriageSection } from './CommentTriage';
import { LostAnchorNote } from './LostAnchorNote';
import { MentionText } from './MentionText';
import { PriorityPin } from './PriorityPicker';
import { Reactions } from './Reactions';
import { RegionBox } from './RegionBox';
import { ReplyComposer, ThreadHeader, ThreadReplies } from './ThreadCard';

/**
 * Strip the leading `tag:` segment from an inspector field value when it's
 * wrapped in backticks. We display the tag itself separately as a chip; the
 * remainder (id, classes, etc.) gets the code style.
 */
function unwrapInline(value: string): string {
  const trimmed = value.trim();
  if (trimmed.startsWith('`') && trimmed.endsWith('`')) return trimmed.slice(1, -1);
  return trimmed;
}

function InspectorCommentBody({ parsed, closed }: { parsed: ParsedInspectorComment; closed: boolean }) {
  return (
    <div class="flex flex-col gap-item">
      {parsed.task && (
        <p
          class="text-(--ds-gray-1000) text-ui leading-body wrap-break-word whitespace-pre-wrap m-0 font-medium"
          style={{ textDecoration: closed ? 'line-through' : 'none', opacity: closed ? 0.55 : 1 }}
        >
          {parsed.task}
        </p>
      )}

      {parsed.fields.length > 0 && (
        <dl class="grid grid-cols-[64px_1fr] gap-x-group gap-y-bond items-baseline text-meta m-0">
          {parsed.fields.map(([label, value]) => {
            const isCode = label === 'Selector';
            return (
              <div key={label} class="contents">
                <dt class="text-meta text-(--ds-gray-900) font-medium tabular-nums">{label}</dt>
                <dd
                  class={cn(
                    'text-(--ds-gray-1000) m-0 wrap-break-word',
                    isCode &&
                      'font-mono text-meta bg-(--ds-gray-alpha-100) border border-(--ds-gray-alpha-400) rounded-md px-item py-bond',
                  )}
                >
                  {isCode ? unwrapInline(value) : value}
                </dd>
              </div>
            );
          })}
        </dl>
      )}

      {parsed.markup && (
        <pre
          class="m-0 text-meta font-mono leading-snug text-(--ds-gray-1000)
                 bg-(--ml-syntax-bg) border border-(--ds-gray-alpha-400) rounded-lg
                 px-item py-item overflow-x-auto max-h-32 whitespace-pre-wrap wrap-break-word"
        >
          {parsed.markup}
        </pre>
      )}
    </div>
  );
}

/** The corner badge of a site-wide pin, opposite the status badge and under the priority one. */
function SiteMark() {
  return (
    <div
      role="img"
      aria-label="Site-wide"
      class="absolute -bottom-1 -left-1 w-4 h-4 rounded-full bg-(--ds-background-100) text-(--ds-gray-1000) grid place-items-center [box-shadow:0_0_0_1.5px_var(--ds-background-100)]"
    >
      <Globe size={10} strokeWidth={2.25} aria-hidden="true" />
    </div>
  );
}

const LOST_OPACITY = 0.6;

/**
 * A comment on the page: the pin and its hover card. Hosts own where it sits and how
 * it reaches files; everything a person sees or does here is the same on both.
 */
export function CommentPinCard({
  op,
  left,
  top,
  region,
  flipH,
  flipV,
  drift,
  cardClass,
  pinStyle,
  onPinClick,
  hoverCard = true,
  active = false,
  move,
  upload,
  resolveUrl,
}: {
  op: CommentOp;
  left: number;
  top: number;
  /** The op's region at the size it shows now. */
  region?: CommentRegion;
  flipH: boolean;
  flipV: boolean;
  /** `text`: anchored by text fingerprint alone, so it may have moved. `lost`, `hidden`: its element is gone or not showing, and the pin marks where it last was. */
  drift?: 'text' | 'lost' | 'hidden';
  /** The card's surface and height cap, which differ between host page and viewer. */
  cardClass: string;
  pinStyle?: CSSProperties;
  /** A click on the pin itself; clicks inside the card don't reach it. */
  onPinClick?: (e: MouseEvent) => void;
  /** Off for a host with no hover, where the pin's click is the only way in. */
  hoverCard?: boolean;
  /** Its thread is open elsewhere (a sidebar): the pin is lightly haloed so the eye finds it while stepping through threads, and its card stays out of the way. */
  active?: boolean;
  /** Lets the author drag the pin. `scale` is layer px per client px; `drop` gets the move in layer px. */
  move?: { scale: number; drop: (delta: Point) => void };
  upload: (file: File | Blob) => Promise<string | null>;
  resolveUrl: (id: string) => string;
}) {
  const status = getCommentStatus(op);
  const closed = isClosed(status);
  const dismissed = status === 'dismissed';
  const inProgress = status === 'in_progress';
  const styles = STATUS_STYLES[status];
  const lost = drift === 'lost' || drift === 'hidden';
  const pinOpacity = lost ? Math.min(styles.pinOpacity, LOST_OPACITY) : styles.pinOpacity;
  const inspector = parseInspectorComment(op.text);
  const replies = getReplies(op.id);
  const hold = useHoldLatch();
  const triage = canTriage();
  const drag = usePinDrag({ scale: move?.scale ?? 1, onDrop: move && canMovePin(op) ? move.drop : undefined });
  const offset = drag.offset.value;
  const siteWide = isSiteWide(op);

  const onContextMenu = (e: MouseEvent) =>
    openContextMenu(e, [
      {
        label: closed ? 'Reopen' : 'Resolve',
        icon: 'check',
        triage: true,
        onClick: () => setOpStatus(op.id, closed ? 'open' : 'resolved'),
      },
      // Only once the work is claimed done: approving is the requester agreeing
      // with a fix, so offering it on an open thread would skip the fix.
      ...(status === 'resolved'
        ? [{ label: 'Approve', icon: 'check' as const, triage: true, onClick: () => setOpStatus(op.id, 'approved') }]
        : []),
      ...(inspector?.task
        ? [{ label: 'Copy task', icon: 'copy' as const, onClick: () => copyText(inspector.task ?? '', 'Task copied') }]
        : []),
      { label: 'Copy text', icon: 'copy', onClick: () => copyText(op.text, 'Comment copied') },
      ...(host.capabilities.siteScope() && canBeSiteWide(op)
        ? [
            {
              label: siteWide ? 'Show on this page only' : 'Show on every page',
              icon: 'globe' as const,
              triage: true,
              onClick: () => setOpScope({ opId: op.id, scope: siteWide ? 'page' : 'site' }),
            },
          ]
        : []),
      { label: 'Delete', icon: 'clear', danger: true, triage: true, onClick: () => deleteOp(op.id) },
    ]);

  return (
    <CardHold value={hold.report}>
      <div
        class={cn(
          'absolute pointer-events-auto cursor-pointer hover:z-50',
          hold.rootCls,
          active && 'z-40',
          offset && 'z-50 cursor-grabbing',
          'group/pin',
          glass.font,
        )}
        style={{ left: left + (offset?.x ?? 0), top: top + (offset?.y ?? 0) }}
        data-anchor-drift={drift}
        data-marker
        data-held={hold.held || undefined}
        onContextMenu={onContextMenu}
        onClick={onPinClick}
        onClickCapture={drag.onClickCapture}
      >
        <RegionBox spot={{ x: 0, y: 0, region }} color={op.color} opacity={pinOpacity} />
        <div class="relative -translate-x-1/2 -translate-y-1/2">
          <div
            onPointerDown={drag.onPointerDown}
            data-active={active || undefined}
            // A marker on someone else's page: flat fill, a surface-coloured ring
            // to separate it from whatever is behind, and one tight shadow. The
            // ring thickens on hover instead of the pin growing. The active pin
            // (the thread open in the sidebar) adds a soft halo in its own colour,
            // inline like the flash ring below because the colour is data.
            class={cn(geist.pin, geist.pinRing, geist.pinHover, 'text-white')}
            style={{
              background: op.color,
              opacity: pinOpacity,
              outline: lost ? `2px dashed ${op.color}` : undefined,
              outlineOffset: lost ? 3 : undefined,
              // A finger on a movable pin drags it instead of scrolling the page.
              touchAction: drag.onPointerDown ? 'none' : undefined,
              userSelect: drag.onPointerDown ? 'none' : undefined,
              ...pinStyle,
              ...(active
                ? {
                    boxShadow: `0 0 0 3px var(--ds-background-100), 0 0 0 6px color-mix(in oklab, ${op.color} 45%, transparent), 0 1px 2px oklch(0 0 0 / 0.3)`,
                  }
                : undefined),
              ...flashRing(op),
            }}
          >
            {op.num}
            {status !== 'open' && (
              <div
                role="img"
                aria-label={STATUS_LABELS[status]}
                class="absolute -bottom-1 -right-1 w-4 h-4 rounded-full text-white grid place-items-center [box-shadow:0_0_0_1.5px_var(--ds-background-100)]"
                style={{ background: styles.bg }}
              >
                {status === 'resolved' && <Check size={9} strokeWidth={2.5} aria-hidden="true" />}
                {status === 'approved' && <CheckCheck size={9} strokeWidth={2.5} aria-hidden="true" />}
                {inProgress && <Loader2 size={9} strokeWidth={2.75} class="animate-spin" aria-hidden="true" />}
                {dismissed && <HelpCircle size={9} strokeWidth={2.5} aria-hidden="true" />}
              </div>
            )}
            {replies.length > 0 && !closed && (
              <div class="absolute -top-2 -right-2 w-4 h-4 rounded-full bg-(--ds-background-100) text-micro font-medium text-(--ds-gray-1000) grid place-items-center [box-shadow:0_0_0_1.5px_var(--ds-background-100)]">
                {replies.length}
              </div>
            )}
            {op.priority && <PriorityPin priority={op.priority} />}
            {siteWide && <SiteMark />}
          </div>

          {/* Hover card. The pin-to-card gap is padding on this wrapper, not a
            positional offset — as dead space it drops :hover mid-crossing and the
            card vanishes before the pointer arrives. */}
          {hoverCard && (
            <div
              class={cn(
                'absolute',
                flipV ? 'bottom-0' : 'top-0',
                flipH ? 'right-full pr-item' : 'left-full pl-item',
                'pointer-events-none group-hover/pin:pointer-events-auto',
                hold.wrapCls,
                // Hidden, not unmounted: a half-written reply must survive the drag.
                (offset || active) && 'invisible',
              )}
            >
              <div
                class={cn(
                  cardClass,
                  inspector ? 'w-[320px]' : 'w-[300px]',
                  'overflow-y-auto',
                  'opacity-0',
                  flipH ? 'translate-x-[6px]' : 'translate-x-[-6px]',
                  'transition-[opacity,translate] duration-ml-fast ease-out',
                  'group-hover/pin:opacity-100 group-hover/pin:translate-x-0',
                  hold.cardCls,
                )}
                // A narrow window has less than a card's width to the pin's left.
                style={flipH ? { maxWidth: `${Math.max(240, left - 32)}px` } : undefined}
                onClick={(e) => e.stopPropagation()}
              >
                <ThreadHeader
                  uid={op.authorId}
                  agent={isAgentAuthored(op) ? op.author : undefined}
                  color={op.color}
                  author={isAgentAuthored(op) && op.author ? agentLabel(op.author) : op.author}
                  ts={op.ts}
                  priority={op.priority}
                  onDelete={triage ? () => deleteOp(op.id) : undefined}
                />

                {(op.assignedAgent || (dismissed && op.dismissReason)) && (
                  <div class="flex items-center gap-item px-panel pb-item">
                    {op.assignedAgent && (
                      // Same treatment as PriorityBadge, and for the same reason: the tinted
                      // capsule made this the loudest thing in the card and set the label in
                      // `styles.color`, which is `transparent` while a thread is open — so an
                      // agent's own annotation drew an empty amber box where its name should be.
                      <span class="text-meta inline-flex items-center gap-bond font-medium text-(--ds-gray-900)">
                        {inProgress ? (
                          <Loader2
                            size={10}
                            strokeWidth={2.75}
                            class="animate-spin"
                            style={{ color: styles.color }}
                            aria-hidden="true"
                          />
                        ) : (
                          <AgentMark id={op.assignedAgent} size={11} />
                        )}
                        {agentLabel(op.assignedAgent)}
                      </span>
                    )}
                    {dismissed && op.dismissReason && (
                      <span class="text-meta text-(--ds-gray-900)">{op.dismissReason}</span>
                    )}
                  </div>
                )}

                <div class={cn(geist.divider, 'mx-panel')} />

                <div class="px-panel py-group">
                  {inspector ? (
                    <InspectorCommentBody parsed={inspector} closed={closed} />
                  ) : (
                    <p
                      class="text-(--ds-gray-1000) text-ui leading-body wrap-break-word whitespace-pre-wrap m-0"
                      style={{ textDecoration: closed ? 'line-through' : 'none', opacity: closed ? 0.55 : 1 }}
                    >
                      <MentionText text={op.text} mentions={op.mentions} />
                    </p>
                  )}
                  <CommentMedia op={op} resolveUrl={resolveUrl} />
                  {lost && <LostAnchorNote op={op} hidden={drift === 'hidden'} class="mt-item" />}
                  <Reactions class="mt-item" opId={op.id} reactions={op.reactions} />
                </div>

                <ThreadReplies replies={replies} resolveUrl={resolveUrl} />

                <AgentFixBanner op={op} />

                <div class={cn(geist.divider, 'mx-panel')} />

                {triage && (
                  <>
                    <TriageSection opId={op.id} status={status} assignee={op.assignee ?? null} />
                    <div class={cn(geist.divider, 'mx-panel')} />
                  </>
                )}

                <ReplyComposer parent={op} upload={upload} resolveUrl={resolveUrl} />
              </div>
            </div>
          )}
        </div>
      </div>
    </CardHold>
  );
}
