import { AGENT_COMMAND } from '../../shared/frame-names';
import type { AgentCommand } from '../../shared/frame-protocol';

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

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
    case AGENT_COMMAND.reload:
      return { type: AGENT_COMMAND.reload };
    default:
      return null;
  }
}

/**
 * Obeys the viewer and nobody else: the page's own scripts, a window it opened and a site that
 * frames the proxy all post to this window too. Both checks, because `source` alone passes a
 * parent that navigated elsewhere and `origin` alone passes any frame at the app's origin.
 */
export function listenForCommands({
  win,
  appOrigin,
  run,
}: {
  win: Pick<EventTarget, 'addEventListener'> & { readonly parent: unknown };
  appOrigin: string;
  run: (command: AgentCommand) => void;
}): void {
  win.addEventListener('message', (e) => {
    if (!(e instanceof MessageEvent) || e.source !== win.parent || e.origin !== appOrigin) return;
    const command = parseAgentCommand(e.data);
    if (command) run(command);
  });
}
