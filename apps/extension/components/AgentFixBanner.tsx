import { cn } from '@marklayer/ui/cn';
import { useState } from 'preact/hooks';
import { track } from '../lib/analytics';
import { agentFix, checkRequest, confirmFixed, reportNotFixed } from '../lib/checkFix';
import { getReplies } from '../lib/ops';
import { canTriage } from '../lib/session-rights';
import type { CommentOp } from '../lib/types';

const actionCls = cn(
  'text-meta font-medium px-group py-item rounded-lg cursor-pointer',
  'border border-(--ds-gray-alpha-400) bg-(--ds-gray-alpha-100) text-(--ds-gray-1000)',
  'transition-[background-color,border-color] duration-ml-fast ease-out hover:border-(--ds-gray-700)',
);

/**
 * "Fixed by <agent>" with check / not fixed / sign off. Renders nothing on any
 * other thread, or for a visitor who may not triage (its verdicts set the status),
 * so a host mounts it unconditionally.
 */
export function AgentFixBanner({ op }: { op: CommentOp }) {
  // Once checked the human is judging the result, so the prompt changes from "look" to "verdict".
  const [checked, setChecked] = useState(false);
  const fix = agentFix({ op, replies: getReplies(op.id) });
  if (!fix || !canTriage()) return null;

  return (
    <div class="px-panel py-group flex flex-col gap-item">
      <div class="min-w-0">
        <span class="text-meta font-semibold text-(--ds-gray-1000)">Fixed by {fix.agent}</span>
        <p class="m-0 mt-bond text-ui leading-body text-(--ds-gray-900) wrap-break-word whitespace-pre-wrap line-clamp-4">
          {fix.summary}
        </p>
      </div>
      <div class="flex gap-item">
        {checked ? (
          <button
            type="button"
            class={actionCls}
            onClick={() => {
              confirmFixed(op.id);
              track('agent_fix_confirmed');
            }}
          >
            Looks good
          </button>
        ) : (
          <button
            type="button"
            class={actionCls}
            onClick={() => {
              checkRequest.value = op.id;
              setChecked(true);
              track('agent_fix_checked');
            }}
          >
            Check it
          </button>
        )}
        <button
          type="button"
          class={actionCls}
          onClick={() => {
            reportNotFixed(op.id);
            setChecked(false);
            track('agent_fix_rejected');
          }}
        >
          Not fixed
        </button>
      </div>
    </div>
  );
}
