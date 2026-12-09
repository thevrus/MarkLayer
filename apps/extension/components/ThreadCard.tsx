import type { CommentPriority } from '@marklayer/types/ops';
import { cn } from '@marklayer/ui/cn';
import { useSignalEffect } from '@preact/signals';
import { Trash2 } from 'lucide-preact';
import { useCallback, useRef, useState } from 'preact/hooks';
import { track } from '../lib/analytics';
import { composerCls, textareaBareCls, trim } from '../lib/buttons';
import { replyRequest } from '../lib/checkFix';
import { geist } from '../lib/geist';
import { glass } from '../lib/glass';
import { pushReply } from '../lib/ops';
import { canWrite } from '../lib/session-rights';
import { timeAgo } from '../lib/time';
import type { CommentOp } from '../lib/types';
import { AttachmentGallery, AttachmentThumbs, ComposerActions, useAttachments } from './AttachmentPicker';
import { MentionText } from './MentionText';
import { MentionTextarea, useMentions } from './MentionTextarea';
import { PriorityBadge } from './PriorityPicker';
import { Reactions } from './Reactions';

/**
 * The parts every annotation thread card is assembled from — comment pins and
 * selection highlights, extension and viewer alike. A selection carries the same
 * thread a comment does, so it reads the same wherever it opens instead of each
 * surface growing its own header and its own reply box.
 */

const DISC_SIZES = { sm: 'w-4 h-4 text-micro', md: 'w-5 h-5 text-meta' } as const;

/** A thread's identity disc: a comment's number, or a person's initial. */
export function ThreadDisc({
  label,
  color,
  size = 'md',
}: {
  label: string;
  color: string;
  size?: keyof typeof DISC_SIZES;
}) {
  return (
    <div
      class={cn(
        'rounded-full text-white font-medium grid place-items-center shrink-0',
        'shadow-[inset_0_1px_0_oklch(1_0_0/0.15)]',
        DISC_SIZES[size],
      )}
      style={{ background: color }}
    >
      {label}
    </div>
  );
}

/**
 * Card shell for a hover card floating over the proxied page in the viewer. The
 * extension's cards sit inside a shadow root over an unknown page and use
 * `geist.surfaceSmall` instead; here the page underneath is ours to sit on.
 */
export const threadCard = trim(`
  bg-(--ds-background-100) border border-(--ds-gray-alpha-400) rounded-xl
  [box-shadow:0_0_0_0.5px_oklch(0_0_0/0.5),0_6px_24px_oklch(0_0_0/0.35),0_16px_48px_oklch(0_0_0/0.25)]
`);

/** Author, time and priority row that opens a thread card. */
export function ThreadHeader({
  label,
  color,
  author,
  ts,
  priority,
  onDelete,
}: {
  /** What sits in the disc — a comment's number, or an author's initial. */
  label: string;
  color: string;
  author: string | undefined;
  ts: number;
  priority: CommentPriority | null | undefined;
  onDelete?: () => void;
}) {
  return (
    <div class="flex items-center gap-2.5 px-3.5 pt-3 pb-2">
      <ThreadDisc label={label} color={color} />
      <span class="text-meta text-(--ds-gray-1000) font-semibold flex-1 truncate">{author || 'Anonymous'}</span>
      {priority && <PriorityBadge priority={priority} />}
      <span class="text-meta text-(--ds-gray-900) font-medium tabular-nums">{timeAgo(ts)}</span>
      {onDelete && (
        <button
          type="button"
          onClick={onDelete}
          aria-label="Delete"
          class="text-(--ds-gray-900) hover:text-(--ds-red-700) transition-colors duration-ml-fast ease-out cursor-pointer shrink-0"
        >
          <Trash2 size={14} strokeWidth={2} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

/** The thread's replies, indented under the root annotation. */
export function ThreadReplies({
  replies,
  resolveUrl,
}: {
  replies: CommentOp[];
  /** Turns an attachment's upload id into a servable `src` — extension/web split, see `AttachmentPicker`. */
  resolveUrl: (id: string) => string;
}) {
  if (replies.length === 0) return null;
  return (
    <>
      <div class={cn(geist.divider, 'mx-3')} />
      {replies.map((reply) => (
        <div key={reply.id} class="px-3.5 py-2 border-l-2 border-(--ds-gray-alpha-400) ml-3">
          <div class="flex items-center gap-2 mb-1">
            <ThreadDisc size="sm" color={reply.color} label={(reply.author || '?').charAt(0).toUpperCase()} />
            <span class="text-meta text-(--ds-gray-1000) font-semibold truncate">{reply.author || 'Anonymous'}</span>
            <span class="text-meta text-(--ds-gray-900) tabular-nums">{timeAgo(reply.ts)}</span>
          </div>
          <p class="m-0 text-(--ds-gray-1000) text-ui leading-body wrap-break-word whitespace-pre-wrap">
            <MentionText text={reply.text} mentions={reply.mentions} />
          </p>
          {reply.attachments && <AttachmentGallery ids={reply.attachments} resolveUrl={resolveUrl} />}
          <Reactions class="mt-1.5" opId={reply.id} reactions={reply.reactions} />
        </div>
      ))}
    </>
  );
}

const replyBtn = trim(`
  text-meta font-medium px-3 py-1.5 rounded-lg cursor-pointer
  border border-(--ds-gray-alpha-400) bg-(--ds-gray-alpha-100) text-(--ds-gray-1000)
  transition-[background-color,border-color] duration-ml-fast ease-out
  hover:border-(--ds-gray-700)
`);

/**
 * Reply box for any thread. `parent` is what the reply hangs off: its id plus the
 * document point the reply inherits, so a selection's replies land on the
 * selection's own text rather than at the top of the page.
 */
export function ReplyComposer({
  parent,
  upload,
  resolveUrl,
}: {
  parent: { id: string; x: number; y: number };
  /** Uploads a file for an attachment and resolves its id back to a `src` — extension/web split, see `AttachmentPicker`. */
  upload: (file: File | Blob) => Promise<string | null>;
  resolveUrl: (id: string) => string;
}) {
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLTextAreaElement | null>(null);
  const { mentionProps, mentions } = useMentions();
  const attachments = useAttachments({ upload });

  // Focus from the ref callback rather than an effect: the textarea only exists
  // once `open` flips, so there is nothing to focus at the click that opens it.
  const mount = useCallback((el: HTMLTextAreaElement | null) => {
    boxRef.current = el;
    el?.focus();
  }, []);

  // "Not fixed" asks for this box by thread id; opening it focuses via `mount`.
  useSignalEffect(() => {
    if (replyRequest.value !== parent.id) return;
    replyRequest.value = null;
    setOpen(true);
  });

  const submit = () => {
    const text = boxRef.current?.value.trim();
    if (!text || attachments.uploading) return;
    pushReply({ parent, text, mentions: mentions(), attachments: attachments.ids });
    track('reply_submitted', { chars: text.length, has_attachment: attachments.ids.length > 0 });
    attachments.reset();
    setOpen(false);
  };

  const cancel = () => {
    track('reply_cancelled');
    setOpen(false);
  };

  if (!canWrite.value) return null;
  if (!open)
    return (
      <div class="flex items-center gap-2 px-3.5 py-2.5">
        <button type="button" onClick={() => setOpen(true)} class={replyBtn}>
          Reply
        </button>
      </div>
    );

  return (
    <div class="px-3 pt-2 pb-2.5">
      <div class={composerCls}>
        <MentionTextarea
          name="reply"
          taRef={mount}
          {...mentionProps}
          placeholder="Reply…"
          rows={1}
          class={cn(textareaBareCls, 'w-full min-h-7 max-h-100 px-2.5 pt-1.5', glass.font)}
          style={{ fieldSizing: 'content', boxSizing: 'border-box' }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              submit();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              cancel();
            }
          }}
          onPaste={(e) => attachments.onPaste(e)}
        />
        <AttachmentThumbs attachments={attachments} resolveUrl={resolveUrl} class="px-2.5" />
        <ComposerActions attachments={attachments} onCancel={cancel} onSubmit={submit} />
      </div>
    </div>
  );
}
