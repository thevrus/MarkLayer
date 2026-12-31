import { AGENT_COMMAND } from '../../shared/frame-names';
import type { AgentCommand, AnchorJob } from '../../shared/frame-protocol';

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const optional = <T>(v: unknown, parse: (v: unknown) => T | null): T | undefined | null =>
  v === undefined ? undefined : parse(v);

function parseRect(v: unknown) {
  if (!isRecord(v) || !isNumber(v.x) || !isNumber(v.y) || !isNumber(v.width) || !isNumber(v.height)) return null;
  return { x: v.x, y: v.y, width: v.width, height: v.height };
}

function parsePoint(v: unknown) {
  return isRecord(v) && isNumber(v.x) && isNumber(v.y) ? { x: v.x, y: v.y } : null;
}

function parsePageAnchor(v: unknown) {
  return isRecord(v) && isNumber(v.page) && isNumber(v.x) && isNumber(v.y) ? { page: v.page, x: v.x, y: v.y } : null;
}

function parseTarget(v: unknown) {
  if (!isRecord(v) || typeof v.selector !== 'string' || typeof v.tag !== 'string') return null;
  const rect = optional(v.rect, parseRect);
  const offsetX = optional(v.offsetX, (n) => (isNumber(n) ? n : null));
  const offsetY = optional(v.offsetY, (n) => (isNumber(n) ? n : null));
  const text = optional(v.text, (t) => (typeof t === 'string' ? t : null));
  if (rect === null || offsetX === null || offsetY === null || text === null) return null;
  return { selector: v.selector, tag: v.tag, rect, offsetX, offsetY, text };
}

/** Characters of context a quote may carry on each side, as `textQuoteSchema` caps them. */
const MAX_CONTEXT = 64;
const isContext = (v: unknown): v is string => typeof v === 'string' && v.length <= MAX_CONTEXT;

function parseQuote(v: unknown) {
  if (!isRecord(v) || typeof v.exact !== 'string' || !isRecord(v.context)) return null;
  const { prefix, suffix } = v.context;
  return isContext(prefix) && isContext(suffix) ? { exact: v.exact, context: { prefix, suffix } } : null;
}

function parseJob(v: unknown): AnchorJob | null {
  if (!isRecord(v) || typeof v.id !== 'string' || !isNumber(v.docX) || !isNumber(v.docY)) return null;
  const target = optional(v.target, parseTarget);
  const pdf = optional(v.pdf, parsePageAnchor);
  const quote = optional(v.quote, parseQuote);
  if (target === null || pdf === null || quote === null) return null;
  return { id: v.id, target, pdf, docX: v.docX, docY: v.docY, quote };
}

/**
 * `agentCommandSchema`, by hand: zod is most of the bytes of an agent inlined into every page.
 * `commands.test.ts` holds the two to the same verdicts.
 */
export function parseAgentCommand(data: unknown): AgentCommand | null {
  if (!isRecord(data)) return null;
  switch (data.type) {
    case AGENT_COMMAND.freeze:
      return typeof data.on === 'boolean' ? { type: AGENT_COMMAND.freeze, on: data.on } : null;
    case AGENT_COMMAND.still:
      return { type: AGENT_COMMAND.still };
    case AGENT_COMMAND.scrollBy:
      return isNumber(data.dx) && isNumber(data.dy) ? { type: AGENT_COMMAND.scrollBy, dx: data.dx, dy: data.dy } : null;
    case AGENT_COMMAND.scrollTo:
      return isNumber(data.top) && typeof data.smooth === 'boolean'
        ? { type: AGENT_COMMAND.scrollTo, top: data.top, smooth: data.smooth }
        : null;
    case AGENT_COMMAND.hideScrollbars:
      return { type: AGENT_COMMAND.hideScrollbars };
    case AGENT_COMMAND.anchors: {
      if (!Array.isArray(data.jobs)) return null;
      const jobs: AnchorJob[] = [];
      for (const raw of data.jobs) {
        const job = parseJob(raw);
        if (!job) return null;
        jobs.push(job);
      }
      return { type: AGENT_COMMAND.anchors, jobs };
    }
    case AGENT_COMMAND.pick: {
      const anchor = optional(data.anchor, parsePoint);
      const end = optional(data.end, parsePoint);
      if (!isNumber(data.req) || !isNumber(data.x) || !isNumber(data.y) || anchor === null) return null;
      if (end === null || typeof data.orBody !== 'boolean') return null;
      return { type: AGENT_COMMAND.pick, req: data.req, x: data.x, y: data.y, anchor, end, orBody: data.orBody };
    }
    case AGENT_COMMAND.resolve: {
      const job = parseJob(data.job);
      return isNumber(data.req) && job ? { type: AGENT_COMMAND.resolve, req: data.req, job } : null;
    }
    case AGENT_COMMAND.check:
      return isNumber(data.req) ? { type: AGENT_COMMAND.check, req: data.req } : null;
    default:
      return null;
  }
}

/**
 * Obeys the viewer and nobody else: the page's own scripts, a window it opened and a site that
 * frames the proxy all post to this window too. Both checks, because `source` alone passes a
 * parent that navigated elsewhere and `origin` alone passes any frame at the app's origin.
 */
export function listenForCommands<T>({
  win,
  appOrigin,
  parse,
  run,
}: {
  win: Pick<EventTarget, 'addEventListener'> & { readonly parent: unknown };
  appOrigin: string;
  parse: (data: unknown) => T | null;
  run: (command: T) => void;
}): void {
  win.addEventListener('message', (e) => {
    if (!(e instanceof MessageEvent) || e.source !== win.parent || e.origin !== appOrigin) return;
    const command = parse(e.data);
    if (command) run(command);
  });
}
