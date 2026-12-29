import { agentLabel, isAgentAuthored } from '@marklayer/types/agents';
import { type CommentOp, type DrawOp, isRootAnnotation, resolveOpStatus } from '@marklayer/types/ops';
import { FIX_KIND, type Notifiable, notifiableFrom } from './types';

/** One annotation an agent resolved, as a destination should hear about it. */
export interface AgentFix {
  annotationId: string;
  /** The reply `marklayer_resolve` posted as its summary. The fix carries its words, so it is not sent twice. */
  summaryId: string | null;
  item: Notifiable;
}

/**
 * The resolved annotations still waiting for a person to check them. Read at send
 * time, so one reopened or approved before the flush is not announced as news.
 */
export function agentFixes({ ids, ops }: { ids: ReadonlySet<string>; ops: DrawOp[] }): AgentFix[] {
  const fixes: AgentFix[] = [];
  for (const op of ops) {
    if (!ids.has(op.id) || !isRootAnnotation(op) || resolveOpStatus(op) !== 'resolved') continue;
    const last = ops.filter((o): o is CommentOp => o.tool === 'comment' && o.parentId === op.id).at(-1);
    // Same reading as the viewer's "Fixed by" banner: the agent's reply counts only as the last word.
    const summary = last && isAgentAuthored(last) && last.text.trim() ? last : null;
    const agent = summary?.author ?? op.assignedAgent;
    const about = notifiableFrom(op)?.text;
    fixes.push({
      annotationId: op.id,
      summaryId: summary?.id ?? null,
      item: {
        kind: FIX_KIND,
        author: agent ? agentLabel(agent) : 'An agent',
        text: summary?.text ?? 'Resolved with no summary',
        priority: op.priority ?? null,
        ...(about && { about }),
      },
    });
  }
  return fixes;
}
