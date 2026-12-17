import { cn } from '@marklayer/ui/cn';
import { Globe } from 'lucide-preact';
import { host } from '../lib/host-config';
import { toast } from '../lib/toasts';
import type { CommentScope } from '../lib/types';
import { Toggle } from './Toggle';
import { Tooltip } from './Tooltip';

/** Marks a new comment as being about something every page shares. Hidden where there are no other pages. */
export function SiteSwitch({ checked, onChange }: { checked: boolean; onChange: (on: boolean) => void }) {
  if (!host.capabilities.siteScope()) return null;
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: Base UI renders the switch as a button inside the label.
    <label class="inline-flex items-center gap-bond h-7 px-bond text-meta text-(--ds-gray-900) select-none">
      <Toggle size="sm" checked={checked} onChange={onChange} />
      Site-wide
      <Tooltip text="For a header, nav or footer: show this on every page of the site that has the element" wrap />
    </label>
  );
}

/** "Site-wide" as a row's quiet fact, the same weight as its priority and device. */
export function SiteLabel({ class: cls }: { class?: string }) {
  return (
    <span
      class={cn('text-meta inline-flex items-center gap-bond font-medium whitespace-nowrap text-(--ds-gray-900)', cls)}
    >
      <Globe size={11} strokeWidth={2} aria-hidden="true" />
      Site-wide
    </span>
  );
}

/** What the switch amounts to on the op. Without an element there is nothing to find on another page. */
export function scopeFor({ siteWide, anchored }: { siteWide: boolean; anchored: boolean }): CommentScope | undefined {
  if (!siteWide) return undefined;
  if (anchored) return 'site';
  toast('No element here to follow, so this stays on this page');
  return undefined;
}
