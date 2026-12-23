import { AreaCard, areaMenuItems, areaPaint } from '@ext/components/AreaCard';
import { AttachmentGallery } from '@ext/components/AttachmentPicker';
import { boxFromDelta } from '@ext/lib/anchor';
import { openContextMenu } from '@ext/lib/context-menu';
import { fileUrl } from '@ext/lib/share';
import type { AreaOp } from '@ext/lib/types';
import { deltaOf } from './anchor-jobs';
import { annotationPanelOpen, focusedAnnotationId } from './ui-state';
import { viewerLink } from './viewer/viewerLink';

interface Props {
  op: AreaOp;
  scrollY: number;
}

export function WebAreaShape({ op, scrollY }: Props) {
  const { resolved, stroke, fill } = areaPaint(op);
  // The annotation open in the sidebar: step to it and the area itself answers.
  const active = annotationPanelOpen.value && focusedAnnotationId.value === op.id;
  const {
    x,
    y,
    width: w,
    height: h,
    strategy,
  } = boxFromDelta({ ...op, delta: deltaOf({ resolved: viewerLink.resolved.value, id: op.id }) });

  return (
    <div class="group/area">
      <div
        class="absolute pointer-events-none rounded-ml-mark"
        style={{
          left: x,
          top: y - scrollY,
          width: w,
          height: h,
          background: fill,
          boxShadow: active
            ? `inset 0 0 0 2px ${stroke}, 0 0 0 2px color-mix(in oklab, ${stroke} 45%, transparent)`
            : `inset 0 0 0 1.5px ${stroke}`,
          opacity: resolved ? 0.7 : 1,
        }}
        data-anchor-drift={strategy === 'text' ? 'text' : undefined}
      />
      <div
        class="absolute pointer-events-auto"
        data-marker
        style={{
          left: x - 6,
          top: y - scrollY - 6,
          width: 14,
          height: 14,
        }}
        onContextMenu={(e) => openContextMenu(e, areaMenuItems(op))}
      >
        <div class="w-3 h-3 rounded-full ring-2 ring-(--ds-background-100)" style={{ background: stroke }} />
        <AreaCard op={op} class="left-3 top-0">
          {op.attachments && <AttachmentGallery ids={op.attachments} resolveUrl={fileUrl} />}
        </AreaCard>
      </div>
    </div>
  );
}
