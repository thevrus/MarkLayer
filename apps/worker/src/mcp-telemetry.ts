import { err, MCP_SERVER_VERSION, type ToolContent } from '@marklayer/agent-tools';
import { agentBrand } from '@marklayer/types/agents';
import { nanoid } from 'nanoid';
import { sha256Hex } from './encoding';
import type { Env, WaitUntil } from './env';
import { captureServer } from './posthog';

/**
 * PostHog's MCP analytics events, sent by hand rather than through `@posthog/mcp`: its wrapper records
 * arguments and results by default and adds arguments to every tool's schema. Ours carry room ids, page
 * URLs and comment text, so only the name, outcome, time and agent brand go out.
 * https://posthog.com/docs/mcp-analytics/installation/other-languages
 */

export interface McpCaller {
  env: Pick<Env['Bindings'], 'POSTHOG_KEY' | 'POSTHOG_HOST'>;
  ctx: WaitUntil;
  /** Null when the client never initialized. */
  session: string | null;
  agentId: string;
  /** `http` is a board's own URL, `account` the signed-in endpoint. */
  transport: 'http' | 'account';
}

/**
 * Hashed, because the raw session is part of a peer id that everyone in the room receives.
 * Clients without one are strangers to each other, so they must not add up to one session.
 */
const sessionKey = async (session: string | null) => `ses_${(await sha256Hex(session ?? nanoid())).slice(0, 32)}`;

async function captureMcp({
  caller,
  event,
  props,
  at,
}: {
  caller: McpCaller;
  event: string;
  at?: Date;
  props: Parameters<typeof captureServer>[3];
}): Promise<void> {
  const { env, ctx, session, agentId, transport } = caller;
  const $session_id = await sessionKey(session);
  await captureServer(
    env,
    ctx,
    event,
    {
      // PostHog's MCP dashboard ignores events without this exact value.
      $mcp_source: 'posthog_mcp_analytics',
      $mcp_server_name: 'marklayer',
      $mcp_server_version: MCP_SERVER_VERSION,
      $mcp_client_name: agentBrand(agentId),
      $session_id,
      transport,
      ...props,
    },
    at,
  );
}

export function captureMcpConnected(caller: McpCaller) {
  const { env, ctx, agentId, transport } = caller;
  captureServer(env, ctx, 'mcp_room_connected', { transport, agent: agentBrand(agentId) });
  ctx.waitUntil(captureMcp({ caller, event: '$mcp_initialize', props: {} }));
}

/** `outcome` is `threw` when the tool never answered, `error` when it answered with one. */
function captureMcpToolCall({
  caller,
  tool,
  outcome,
  started,
}: {
  caller: McpCaller;
  tool: string;
  outcome: 'ok' | 'error' | 'threw';
  started: number;
}) {
  const ok = outcome === 'ok';
  const durationMs = Date.now() - started;
  captureServer(caller.env, caller.ctx, 'mcp_tool_called', { tool, ok, duration_ms: durationMs });
  caller.ctx.waitUntil(
    captureMcp({
      caller,
      event: '$mcp_tool_call',
      // The start, as PostHog asks: a watch can stay parked for minutes before it answers.
      at: new Date(started),
      props: {
        $mcp_tool_name: tool,
        $mcp_resource_name: tool,
        $mcp_is_error: !ok,
        $mcp_duration_ms: durationMs,
        ...(ok ? {} : { $mcp_error_type: outcome === 'threw' ? 'internal' : 'Error' }),
      },
    }),
  );
}

/** A tool handler that reports its name, outcome and time, also when it throws. */
export const countedTool =
  ({ caller, tool, run }: { caller: McpCaller; tool: string; run: (args: unknown) => Promise<ToolContent | null> }) =>
  async (args: unknown): Promise<ToolContent> => {
    const started = Date.now();
    let outcome: 'ok' | 'error' | 'threw' = 'threw';
    try {
      const answered = (await run(args)) ?? err(`unknown tool: ${tool}`);
      outcome = answered.isError ? 'error' : 'ok';
      return answered;
    } finally {
      captureMcpToolCall({ caller, tool, outcome, started });
    }
  };
