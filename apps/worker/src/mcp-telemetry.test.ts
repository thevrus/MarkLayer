import { afterEach, beforeEach, expect, test } from 'bun:test';
import { err, MCP_SERVER_VERSION, ok } from '@marklayer/agent-tools';
import { captureMcpConnected, countedTool, type McpCaller } from './mcp-telemetry';

const realFetch = globalThis.fetch;
let bodies: string[] = [];
let pending: Promise<unknown>[] = [];

beforeEach(() => {
  bodies = [];
  pending = [];
  globalThis.fetch = Object.assign(
    async (_input: unknown, init?: { body?: unknown }) => {
      bodies.push(String(init?.body));
      return new Response(null);
    },
    { preconnect: realFetch.preconnect },
  );
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

const caller = (over: Partial<McpCaller> = {}): McpCaller => ({
  env: { POSTHOG_KEY: 'phc_test', POSTHOG_HOST: 'https://ph.test' },
  ctx: { waitUntil: (sent: Promise<unknown>) => void pending.push(sent) },
  session: 'claude.abc123',
  agentId: 'claude',
  transport: 'http',
  ...over,
});

async function sent(event: string) {
  // Only what was handed to waitUntil outlives the response on a Worker.
  await Promise.all(pending);
  return bodies.map((body) => JSON.parse(body)).filter((body) => body.event === event);
}

test('a tool call carries everything the MCP dashboard needs, and survives the scrubber', async () => {
  await countedTool({ caller: caller(), tool: 'marklayer_reply', run: async () => err('no such comment') })({});
  const [event] = await sent('$mcp_tool_call');
  expect(event.properties).toMatchObject({
    $mcp_source: 'posthog_mcp_analytics',
    $mcp_server_name: 'marklayer',
    $mcp_server_version: MCP_SERVER_VERSION,
    $mcp_tool_name: 'marklayer_reply',
    $mcp_is_error: true,
    $mcp_error_type: 'Error',
    $mcp_duration_ms: expect.any(Number),
    $mcp_client_name: 'claude',
    $process_person_profile: false,
  });
});

test('one connection is one session, and its raw id never leaves', async () => {
  captureMcpConnected(caller());
  await countedTool({ caller: caller(), tool: 'marklayer_reply', run: async () => ok({}) })({});
  const [init] = await sent('$mcp_initialize');
  const [call] = await sent('$mcp_tool_call');
  expect(init.properties.$session_id).toMatch(/^ses_[0-9a-f]{32}$/);
  expect(call.properties.$session_id).toBe(init.properties.$session_id);
  expect(bodies.join()).not.toContain('abc123');
});

test('clients without a session do not merge into one, and a typed agent name is not sent', async () => {
  const stranger = caller({ session: null, agentId: 'ada-laptop' });
  const reply = countedTool({ caller: stranger, tool: 'marklayer_reply', run: async () => ok({}) });
  await reply({});
  await reply({});
  const calls = await sent('$mcp_tool_call');
  expect(new Set(calls.map((call) => call.properties.$session_id)).size).toBe(2);
  expect(bodies.join()).not.toContain('ada-laptop');
});

test('a slow call is dated from when it started, not when it answered', async () => {
  const before = Date.now();
  const run = async () => {
    await Bun.sleep(40);
    return ok({});
  };
  await countedTool({ caller: caller(), tool: 'marklayer_reply', run })({});
  const [event] = await sent('$mcp_tool_call');
  expect(Date.parse(event.timestamp) - before).toBeLessThan(30);
  expect(event.properties.$mcp_duration_ms).toBeGreaterThanOrEqual(30);
});

test('a tool that throws is still counted, and still throws', async () => {
  const run = async () => {
    throw new Error('room gone');
  };
  await expect(countedTool({ caller: caller(), tool: 'marklayer_reply', run })({})).rejects.toThrow('room gone');
  const [event] = await sent('$mcp_tool_call');
  expect(event.properties).toMatchObject({ $mcp_is_error: true, $mcp_error_type: 'internal' });
});
