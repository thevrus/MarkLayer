import {
  callTool,
  err,
  instructionsFor,
  MCP_SERVER_VERSION,
  ok,
  type ToolContent,
  type ToolSpec,
  toolsFor,
} from '@marklayer/agent-tools';
import { parseRoomRef } from '@marklayer/brand/links';
import { parseFetchableUrl } from '@marklayer/types/net';
import { McpServer, WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/server';
import { nanoid } from 'nanoid';
import { z } from 'zod/mini';
import { isRestrictedUrl } from '../shared/restricted-hosts';
import { ownedStore } from './auth/store';
import type { Env, WaitUntil } from './env';
import { openRoom } from './lock/gate';
import { asksForPassword, REFUSALS } from './lock/refusals';
import { describedSchema, loadRoom, mcpSession, type PageSettings } from './mcp';
import { captureServer } from './posthog';
import { createPreviewRoom } from './preview';
import { annotationStore } from './store';

/**
 * One MCP server for a whole account. `/s/:id/mcp` is a board per URL and needs no sign-in, since the id is the
 * access. This one sits behind OAuth (oauth.ts), so it can list the person's boards and make new ones, and takes
 * the board as a `room` argument on every tool the per-board endpoint has.
 */
type McpEnv = PageSettings &
  Pick<Env['Bindings'], 'DB' | 'ANNOTATION_ROOM' | 'UPLOAD_BUDGET' | 'POSTHOG_KEY' | 'POSTHOG_HOST'>;

const ROOM_PROPERTY = {
  type: 'string',
  description: 'The board: its share link, or the id at the end of it.',
};

function withRoom(schema: ToolSpec['inputSchema']): ToolSpec['inputSchema'] {
  return {
    ...schema,
    properties: { room: ROOM_PROPERTY, ...schema.properties },
    required: ['room', ...(schema.required ?? [])],
  };
}

const roomArgs = z.looseObject({ room: z.string() });
const createBoardArgs = z.object({ url: z.string() });

const INSTRUCTIONS =
  'This server covers every board on the account: marklayer_list_boards finds one, marklayer_create_board opens one, ' +
  'and every other tool takes its share link as `room`. ' +
  instructionsFor({ transport: 'http', readOnly: null });

/** Makes a room rather than working in one, so it takes no `room`. */
const MAKES_ROOM = 'marklayer_share_preview';

/** The OAuth token is not a room password: with no headers the door does not count it as a wrong guess. */
const NO_HEADERS = new Headers();

interface Caller {
  env: McpEnv;
  ctx: WaitUntil;
  userId: string;
  origin: string;
  agentId: string;
  session: string;
}

async function listBoards({ env, userId, origin }: Caller): Promise<ToolContent> {
  const boards = await ownedStore(env.DB).listAnnotations(userId);
  return ok(
    boards.map(({ id, url, createdAt, lastAccessedAt, access }) => ({
      room: `${origin}/s/${id}`,
      url,
      createdAt,
      lastAccessedAt,
      access,
    })),
  );
}

async function createBoard({ caller, args }: { caller: Caller; args: unknown }): Promise<ToolContent> {
  const { env, ctx, userId, origin } = caller;
  const parsed = createBoardArgs.safeParse(args);
  const gate = parsed.success ? parseFetchableUrl(parsed.data.url.trim(), { self: origin }) : null;
  if (!gate?.ok) return err('`url` must be a public http(s) page');
  if (isRestrictedUrl(gate.url)) return err('this site cannot be opened in MarkLayer');
  const id = nanoid();
  const url = gate.url.href;
  await annotationStore(env.DB).create({ id, ops: [], url, width: null, expiresAt: null });
  await ownedStore(env.DB).claimAnnotation({ id, ownerId: userId });
  captureServer(env, ctx, 'agent_board_created', {});
  return ok({ room: `${origin}/s/${id}`, url });
}

async function runTool({
  name,
  args,
  caller,
}: {
  name: string;
  args: unknown;
  caller: Caller;
}): Promise<ToolContent | null> {
  const { env, ctx, userId, origin, agentId, session } = caller;
  const user = { id: userId };
  const createPreview: Parameters<typeof callTool>[0]['createPreview'] = (request) =>
    createPreviewRoom({ env, request, agentId, origin, headers: NO_HEADERS, user });
  if (name === MAKES_ROOM) return callTool({ name, args, room: null, apiBase: origin, createPreview });

  const parsed = roomArgs.safeParse(args);
  const id = parsed.success ? parseRoomRef(parsed.data.room) : null;
  if (!parsed.success || !id) return err('`room` must be a share link or board id');
  const door = await openRoom({ env, id, headers: NO_HEADERS, ctx, user });
  if (!door.ok) {
    return err(
      asksForPassword(door.reason)
        ? `this board is password protected and belongs to someone else; connect to ${origin}/s/${id}/mcp with its password`
        : REFUSALS[door.reason].error,
    );
  }
  // On a room's own URL an unwritten id is about to become one; here it is a mistyped link.
  if (!door.exists) return err('no board at that link');
  const room = await loadRoom({ stub: door.stub, roomId: id, agentId, session, env, readOnly: false });
  const { room: _ref, ...rest } = parsed.data;
  return callTool({ name, args: rest, room, apiBase: origin, createPreview });
}

function buildAccountServer(caller: Caller): McpServer {
  const server = new McpServer({ name: 'marklayer', version: MCP_SERVER_VERSION }, { instructions: INSTRUCTIONS });
  /** Name, outcome and time only, as on the per-board endpoint. */
  const counted =
    ({ tool, run }: { tool: string; run: (args: unknown) => Promise<ToolContent | null> }) =>
    async (args: unknown): Promise<ToolContent> => {
      const started = Date.now();
      let answered: ToolContent | null = null;
      try {
        answered = await run(args);
      } finally {
        captureServer(caller.env, caller.ctx, 'mcp_tool_called', {
          tool,
          ok: answered !== null && !answered.isError,
          duration_ms: Date.now() - started,
        });
      }
      return answered ?? err(`unknown tool: ${tool}`);
    };

  server.registerTool(
    'marklayer_list_boards',
    {
      description: 'List the boards saved to this account, most recently opened first, each with its share link.',
      inputSchema: describedSchema({ type: 'object', additionalProperties: false, properties: {} }),
      annotations: { readOnlyHint: true },
    },
    counted({ tool: 'marklayer_list_boards', run: () => listBoards(caller) }),
  );
  server.registerTool(
    'marklayer_create_board',
    {
      description:
        'Open a new board on a public web page and save it to this account. Returns the share link, to send to ' +
        'reviewers and to pass as `room`.',
      inputSchema: describedSchema({
        type: 'object',
        additionalProperties: false,
        properties: { url: { type: 'string', description: 'The page to review, e.g. https://example.com/pricing' } },
        required: ['url'],
      }),
      annotations: { readOnlyHint: false },
    },
    counted({ tool: 'marklayer_create_board', run: (args) => createBoard({ caller, args }) }),
  );
  for (const { name, description, inputSchema, annotations } of toolsFor('http')) {
    server.registerTool(
      name,
      {
        description,
        inputSchema: describedSchema(name === MAKES_ROOM ? inputSchema : withRoom(inputSchema)),
        annotations,
      },
      counted({ tool: name, run: (args) => runTool({ name, args, caller }) }),
    );
  }
  return server;
}

export async function handleAccountMcpRequest({
  request,
  env,
  ctx,
  userId,
}: {
  request: Request;
  env: McpEnv;
  ctx: WaitUntil;
  userId: string;
}): Promise<Response> {
  const { session, brand, minted } = await mcpSession(request);
  const agentId = brand ?? 'agent';
  if (minted) captureServer(env, ctx, 'mcp_room_connected', { transport: 'account', agent: agentId });
  const server = buildAccountServer({ env, ctx, userId, origin: new URL(request.url).origin, agentId, session });
  // Nothing is held between requests, as on the per-board endpoint.
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  await server.connect(transport);
  const response = await transport.handleRequest(request);
  if (!minted) return response;
  const named = new Response(response.body, response);
  named.headers.set('Mcp-Session-Id', session);
  return named;
}
