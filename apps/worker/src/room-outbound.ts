import type { DrawOp } from '@marklayer/types/ops';
import type { IntegrationProvider } from '../shared/integrations';
import { createBreaker } from './breaker';
import { deliver, parseIntegrations } from './integrations/deliver';
import { type AgentFix, agentFixes } from './integrations/fixes';
import { notifiableFrom, type RoomEvent } from './integrations/types';
import { annotationStore } from './store';

/** Consecutive all-failed flushes before a destination stops being asked. Unlike the fetch relay's, it never re-tests. */
const MAX_FAILURES = 3;

/** The room a flush is for. */
export interface OutboundRoom {
  db: D1Database;
  roomId: string;
  roomUrl: string;
  origin: string;
  ops: () => DrawOp[];
}

/** What happened since the last flush. */
interface Batch {
  created: DrawOp[];
  fixes: AgentFix[];
}

/** Null: nothing in this batch was for it. */
type Send = (batch: Batch) => Promise<{ sent: number; failed: number } | null>;

/** A destination with its own wiring, beside the webhook providers every room can list. */
export interface OutboundDestination {
  /** The webhook provider it stands in for on a room that uses it: one post per channel (D5). */
  replaces: IntegrationProvider;
  /** How this room sends here, or null if it does not use it. Asked every flush, even with the breaker open. */
  open: (room: OutboundRoom) => Promise<Send | null>;
}

/**
 * What a room sends out: new annotations and agents' fixes, batched on the room's own flush alarm
 * so ten comments in a burst arrive as one message. One queue, one `flush`, and
 * every destination behind it, which is what stops a room posting twice.
 */
export class OutboundQueue {
  private pending: DrawOp[] = [];
  private readonly resolved = new Set<string>();
  private readonly delivery = createBreaker({ trips: MAX_FAILURES });
  private readonly destinations: { destination: OutboundDestination; breaker: ReturnType<typeof createBreaker> }[];

  constructor(destinations: OutboundDestination[]) {
    this.destinations = destinations.map((destination) => ({
      destination,
      breaker: createBreaker({ trips: MAX_FAILURES }),
    }));
  }

  queue(op: DrawOp): void {
    if (notifiableFrom(op)) this.pending.push(op);
  }

  /** An agent resolved this one. A person's own resolve is not news to the people it would tell. */
  queueFix(opId: string): void {
    this.resolved.add(opId);
  }

  /**
   * Drains before awaiting anything: a send that fails must not replay the same
   * annotations on the next flush, and a slow send must not block the ops
   * arriving while it is in flight. A room past the breaker still discards each
   * batch rather than accumulating every comment it ever sees.
   */
  async flush({
    db,
    roomId,
    origin,
    pageUrl,
    ops,
  }: {
    db: D1Database;
    roomId: string;
    origin: string;
    pageUrl: string | null;
    ops: () => DrawOp[];
  }): Promise<void> {
    if (this.pending.length === 0 && this.resolved.size === 0) return;
    const fixes = this.resolved.size > 0 ? agentFixes({ ids: this.resolved, ops: ops() }) : [];
    const summaries = new Set(fixes.map((f) => f.summaryId));
    const created = this.pending.filter((op) => !summaries.has(op.id));
    this.pending = [];
    this.resolved.clear();
    if (created.length === 0 && fixes.length === 0) return;
    const roomUrl = `${origin}/s/${roomId}`;

    // These first, because which ones the room uses decides what the providers get.
    const replaced = new Set<IntegrationProvider>();
    for (const { destination, breaker } of this.destinations) {
      const send = await destination.open({ db, roomId, roomUrl, origin, ops });
      if (!send) continue;
      replaced.add(destination.replaces);
      if (!breaker.admits()) continue;
      const result = await send({ created, fixes });
      if (!result) continue;
      if (result.sent > 0 || result.failed === 0) breaker.succeeded();
      else breaker.failed();
    }

    if (!this.delivery.admits()) return;
    const row = await annotationStore(db).getIntegrations(roomId);
    const integrations = parseIntegrations(row?.integrations ?? null).filter((i) => !replaced.has(i.provider));
    if (integrations.length === 0) return;
    const items = created.flatMap((op) => {
      const item = notifiableFrom(op);
      return item ? [item] : [];
    });
    const events: RoomEvent[] = [
      { type: 'annotations.created', items },
      { type: 'annotations.resolved', items: fixes.map((f) => f.item) },
    ];
    let sent = 0;
    let failed = 0;
    // In turn, not at once, so a channel reads the comment before its fix.
    for (const event of events) {
      const result = await deliver({ integrations, event, roomUrl, pageUrl });
      sent += result.sent;
      failed += result.failed;
    }
    // One destination succeeding is enough to say the room is still wired up.
    if (sent > 0) this.delivery.succeeded();
    else if (failed > 0) this.delivery.failed();
  }
}
