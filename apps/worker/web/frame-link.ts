import type { PageAnchor, TargetElement } from '@marklayer/types/ops';
import { type ReadonlySignal, signal, useSignalEffect } from '@preact/signals';
import { useMemo } from 'preact/hooks';
import {
  AGENT_COMMAND,
  type AgentCommand,
  type AnchorJob,
  type AnchorResult,
  FRAME_MESSAGE,
  type FrameMessage,
  type FrameViewport,
  type HeldAnchors,
  onFrameMessage,
  type PageCheck,
  type PageSpan,
  proxyFrameOrigin,
  tellFrameAgent,
  type VideoState,
} from '../shared/frame-protocol';

export interface Picked {
  target?: TargetElement;
  pdf?: PageAnchor;
  /** The far corner of the box that was picked, on a document. */
  pdfEnd?: PageAnchor;
}

/** Long enough for any page that is answering; past it the frame has no agent, which leaves nothing to bind to. */
const REPLY_TIMEOUT_MS = 2000;
/** A check reads every element on the page, so it gets longer. */
const CHECK_TIMEOUT_MS = 10_000;

type Reply =
  | { kind: 'pick'; settle: (picked: Picked | null) => void }
  | { kind: 'resolve'; settle: (r: AnchorResult | null) => void }
  | { kind: 'check'; settle: (r: PageCheck | null) => void };

/**
 * The viewer's side of one frame's anchors: it hands the agent the jobs, keeps the latest positions
 * of the document now in the frame, and runs one-shot picks and resolves. Without the hook, so it
 * can be driven message by message.
 */
export function createFrameLink({ send }: { send: (command: AgentCommand) => void }) {
  const resolved = signal<ReadonlyMap<string, AnchorResult>>(new Map());
  const viewport = signal<FrameViewport | null>(null);
  const held = signal<HeldAnchors | null>(null);
  /** The pages of the PDF or image in the frame, in order; null for a web page, or before they are laid out. */
  const pages = signal<{ doc: string; spans: PageSpan[] } | null>(null);
  /** Thumbnails of those pages drawn so far, by page number. */
  const thumbs = signal<ReadonlyMap<number, string>>(new Map());
  /** The player of the video in the frame; null for anything that does not play, or before it can. */
  const video = signal<VideoState | null>(null);
  /** The document in the frame, by the id its agent stamps on everything it says. */
  let doc: string | null = null;
  /** Documents the frame has moved on from: a late word from one of them describes nothing on screen. */
  const left = new Set<string>();
  let jobs: AnchorJob[] = [];
  let nextReq = 1;
  const pending = new Map<number, Reply>();
  /** The newest pick per caller key, so an answer to one it has since replaced is dropped. */
  const latestPick = new Map<string, number>();

  const clearPages = () => {
    pages.value = null;
    thumbs.value = new Map();
    video.value = null;
  };

  /** Follows the frame onto a document it has not seen; false for one it already left. */
  const follow = (id: string): boolean => {
    if (left.has(id)) return false;
    if (id === doc) return true;
    if (doc) left.add(doc);
    doc = id;
    // Site-wide marks share ids across pages; the last page's spots would show until this one answers.
    resolved.value = new Map([...resolved.peek()].filter(([key]) => !key.startsWith('site:')));
    held.value = null;
    clearPages();
    // A new page knows none of the anchors yet; the old one's positions stay up until it answers.
    send({ type: AGENT_COMMAND.anchors, jobs });
    return true;
  };

  const receive = (message: FrameMessage) => {
    switch (message.type) {
      case FRAME_MESSAGE.agentState:
        follow(message.doc);
        break;
      case FRAME_MESSAGE.anchorsResolved:
        if (!follow(message.doc)) return;
        resolved.value = new Map(message.results.map((r) => [r.id, r]));
        viewport.value = message.viewport;
        held.value = message.held ?? null;
        break;
      case FRAME_MESSAGE.docPages:
        if (follow(message.doc)) pages.value = { doc: message.doc, spans: message.pages };
        break;
      case FRAME_MESSAGE.docThumb:
        if (follow(message.doc)) thumbs.value = new Map(thumbs.peek()).set(message.page, message.src);
        break;
      case FRAME_MESSAGE.docVideo: {
        const { type: _type, ...state } = message;
        if (follow(message.doc)) video.value = state;
        break;
      }
      case FRAME_MESSAGE.picked: {
        const reply = pending.get(message.req);
        if (reply?.kind !== 'pick' || !follow(message.doc)) return;
        pending.delete(message.req);
        reply.settle({ target: message.target, pdf: message.pdf, pdfEnd: message.pdfEnd });
        break;
      }
      case FRAME_MESSAGE.resolved: {
        const reply = pending.get(message.req);
        if (reply?.kind !== 'resolve' || !follow(message.doc)) return;
        pending.delete(message.req);
        reply.settle(message.result);
        break;
      }
      case FRAME_MESSAGE.checked: {
        const reply = pending.get(message.req);
        if (reply?.kind !== 'check' || !follow(message.doc)) return;
        pending.delete(message.req);
        const { type: _type, req: _req, doc: _doc, ...check } = message;
        reply.settle(check);
        break;
      }
    }
  };

  /** Sends a request and waits for its reply; null when none comes, because nothing in the frame is listening. */
  const ask = <T>({
    req,
    command,
    reply,
    timeoutMs = REPLY_TIMEOUT_MS,
  }: {
    req: number;
    command: AgentCommand;
    reply: (settle: (v: T | null) => void) => Reply;
    timeoutMs?: number;
  }) =>
    new Promise<T | null>((resolve) => {
      const timer = setTimeout(() => {
        if (pending.delete(req)) resolve(null);
      }, timeoutMs);
      pending.set(
        req,
        reply((v) => {
          clearTimeout(timer);
          resolve(v);
        }),
      );
      send(command);
    });

  return {
    resolved,
    viewport,
    held,
    pages,
    thumbs,
    video,
    clearPages,
    receive,
    setJobs: (next: AnchorJob[]) => {
      jobs = next;
      send({ type: AGENT_COMMAND.anchors, jobs });
    },
    /**
     * What is under the document point (x, y), bound for an op. Null when a newer pick under the same
     * `key` replaced this one; `{}` when there is nothing to bind to.
     */
    pick: async ({
      key,
      x,
      y,
      anchor,
      end,
      orBody = false,
    }: {
      key: string;
      x: number;
      y: number;
      anchor?: { x: number; y: number };
      end?: { x: number; y: number };
      orBody?: boolean;
    }): Promise<Picked | null> => {
      const req = nextReq++;
      latestPick.set(key, req);
      const picked = doc
        ? await ask<Picked>({
            req,
            command: { type: AGENT_COMMAND.pick, req, x, y, anchor, end, orBody },
            reply: (settle) => ({ kind: 'pick', settle }),
          })
        : {};
      if (latestPick.get(key) !== req) return null;
      return picked ?? {};
    },
    /** One job resolved against the page now in the frame, for a caller that cannot wait on the stream. */
    resolve: async (job: AnchorJob): Promise<AnchorResult | null> => {
      if (!doc) return null;
      const req = nextReq++;
      return ask<AnchorResult>({
        req,
        command: { type: AGENT_COMMAND.resolve, req, job },
        reply: (settle) => ({ kind: 'resolve', settle }),
      });
    },
    /** What is wrong with the page now in the frame; null when it did not answer. */
    check: async (): Promise<PageCheck | null> => {
      if (!doc) return null;
      const req = nextReq++;
      return ask<PageCheck>({
        req,
        command: { type: AGENT_COMMAND.check, req },
        reply: (settle) => ({ kind: 'check', settle }),
        timeoutMs: CHECK_TIMEOUT_MS,
      });
    },
  };
}

export type FrameLink = ReturnType<typeof createFrameLink>;

/** A frame's link, fed its messages and kept on `jobs`. */
export function useFrameLink({
  frameRef,
  jobs,
}: {
  frameRef: { current: HTMLIFrameElement | null };
  jobs: ReadonlySignal<AnchorJob[]>;
}): FrameLink {
  const link = useMemo(
    () => createFrameLink({ send: (command) => tellFrameAgent({ frame: frameRef.current, command }) }),
    [],
  );
  useSignalEffect(() =>
    onFrameMessage({
      frames: () => [frameRef.current],
      origin: proxyFrameOrigin(),
      handler: ({ message }) => link.receive(message),
    }),
  );
  useSignalEffect(() => link.setJobs(jobs.value));
  return link;
}
