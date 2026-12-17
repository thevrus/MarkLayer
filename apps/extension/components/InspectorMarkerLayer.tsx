import { isClosed } from '@marklayer/types/ops';
import { cn } from '@marklayer/ui/cn';
import { openContextMenu } from '../lib/context-menu';
import { geist } from '../lib/geist';
import { glass } from '../lib/glass';
import { scrollTick } from '../lib/host-mutations';
import { Icon } from '../lib/icons';
import { useMarkHover } from '../lib/mark-hover';
import { deleteOp, inspects, setOpStatus } from '../lib/ops';
import { MARKER_LAYER } from '../lib/popover';
import { toClient } from '../lib/scroller';
import { STATUS_LABELS, STATUS_STYLES } from '../lib/status-ui';
import { copyText } from '../lib/toasts';
import type { InspectOp } from '../lib/types';
import { MentionText } from './MentionText';

function InspectorMarker({ op }: { op: InspectOp }) {
  scrollTick.value; // subscribe — repositions when window scrolls
  const status = op.status ?? 'open';
  const styles = STATUS_STYLES[status];
  const resolved = isClosed(status);

  // Anchor at the top-left corner of the saved element rect, viewport-relative.
  // Marker shows a small pin even after the page reflows; the saved rect goes
  // stale by design (the inspect op is a snapshot), so we don't try to re-find
  // the live element.
  const { x, y } = toClient(op.rect);
  const w = op.rect.width;
  const h = op.rect.height;
  // The stroke, not the whole box: an inspected container would otherwise open its
  // card on a rest anywhere inside it, over every annotation nested in it.
  const peek = useMarkHover([
    { x: x - 4, y: y - 4, width: w + 8, height: 8 },
    { x: x - 4, y: y + h - 4, width: w + 8, height: 8 },
    { x: x - 4, y: y - 4, width: 8, height: h + 8 },
    { x: x + w - 4, y: y - 4, width: 8, height: h + 8 },
  ]);

  const flipH = x + w + 280 > innerWidth;
  const flipV = y + 280 > innerHeight;

  const onContextMenu = (e: MouseEvent) =>
    openContextMenu(e, [
      {
        label: resolved ? 'Reopen' : 'Resolve',
        icon: 'check',
        triage: true,
        onClick: () => setOpStatus(op.id, resolved ? 'open' : 'resolved'),
      },
      { label: 'Copy markdown', icon: 'copy', onClick: () => copyText(op.markdown, 'Markdown copied') },
      ...(op.comment
        ? [{ label: 'Copy task', icon: 'copy' as const, onClick: () => copyText(op.comment ?? '', 'Task copied') }]
        : []),
      { label: 'Delete', icon: 'clear', danger: true, triage: true, onClick: () => deleteOp(op.id) },
    ]);

  const stroke = resolved ? 'var(--color-ml-resolved)' : op.color;

  return (
    <>
      {/* Faint outline of the original element rect — gives spatial context for the pin */}
      <div
        class="absolute pointer-events-none rounded-ml-mark"
        style={{
          left: x,
          top: y,
          width: w,
          height: h,
          boxShadow: `inset 0 0 0 1px ${stroke}`,
          opacity: resolved ? 0.35 : 0.55,
        }}
      />
      <div
        class="absolute pointer-events-auto group/inspect"
        style={{ left: x - 6, top: y - 6, width: 16, height: 16 }}
        data-marker
        data-held={peek || undefined}
        onContextMenu={onContextMenu}
      >
        <div
          class="w-4 h-4 rounded-md inline-flex items-center justify-center ring-2 ring-(--ds-background-100) shadow-[0_1px_2px_oklch(0_0_0/0.25)]"
          style={{ background: stroke, opacity: styles.pinOpacity }}
        >
          <span class="text-meta font-medium text-white leading-none">
            <Icon name="terminal" size={9} />
          </span>
        </div>
        <div
          class={cn(
            'absolute group-hover/inspect:block z-10 w-[260px]',
            peek ? 'block' : 'hidden',
            flipV ? 'bottom-4' : 'top-4',
            flipH ? 'right-4' : 'left-4',
            geist.surfaceSmall,
            glass.font,
            'p-panel',
          )}
        >
          <div class="flex items-center justify-between gap-item mb-bond">
            <span class={geist.sectionLabel}>Inspect</span>
            {status !== 'open' && (
              <span
                class="text-meta font-medium px-item py-bond rounded-sm"
                style={{ background: `color-mix(in oklch, ${styles.bg} 18%, transparent)`, color: styles.color }}
              >
                {STATUS_LABELS[status]}
              </span>
            )}
          </div>
          <code
            class="block text-meta text-(--ds-gray-1000) bg-(--ds-gray-alpha-100) border border-(--ds-gray-alpha-400)
                     rounded-lg px-item py-item wrap-break-word font-mono leading-snug max-h-12 overflow-hidden mb-item"
          >
            {op.selector}
          </code>
          {op.comment ? (
            <p
              class="text-meta text-(--ds-gray-1000) m-0 leading-relaxed whitespace-pre-wrap"
              style={{ textDecoration: resolved ? 'line-through' : 'none', opacity: resolved ? 0.55 : 1 }}
            >
              <MentionText text={op.comment} mentions={op.mentions} />
            </p>
          ) : (
            <p class="text-meta text-(--ds-gray-900) m-0">No task description</p>
          )}
          <div class="flex items-center justify-between mt-item">
            <span class="text-meta text-(--ds-gray-900) font-medium">{op.author ?? 'Anonymous'}</span>
            {op.assignedAgent && <span class="text-meta text-(--ds-gray-900) font-medium">→ {op.assignedAgent}</span>}
          </div>
        </div>
      </div>
    </>
  );
}

export function InspectorMarkerLayer() {
  const ops = inspects.value;
  if (!ops.length) return null;
  return (
    <div class={cn(MARKER_LAYER, 'pointer-events-none')}>
      {ops.map((op) => (
        <InspectorMarker key={op.id} op={op} />
      ))}
    </div>
  );
}
