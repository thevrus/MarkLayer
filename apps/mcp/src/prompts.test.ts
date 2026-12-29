import { afterAll, expect, test } from 'bun:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const client = new Client({ name: 'test', version: '1' });
afterAll(() => client.close());

test('a stdio client can list the prompts and run one, before any room is connected', async () => {
  const cli = new URL('./cli.ts', import.meta.url).pathname;
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [cli] }));
  const { prompts } = await client.listPrompts();
  expect(prompts.map((p) => p.name)).toEqual(['fix', 'review']);
  const { messages } = await client.getPrompt({ name: 'fix' });
  expect(JSON.stringify(messages)).toContain('marklayer_connect_room');
  await expect(client.getPrompt({ name: 'nope' })).rejects.toThrow('unknown prompt: nope');
});
