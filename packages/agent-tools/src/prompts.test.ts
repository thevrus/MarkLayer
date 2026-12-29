import { expect, test } from 'bun:test';
import { promptsFor } from './prompts';
import { toolsFor } from './tools';

test.each(['http', 'stdio'] as const)(
  'a %s prompt sends the agent only to tools that transport serves',
  (transport) => {
    const served = toolsFor(transport).map((tool) => tool.name);
    for (const { text } of promptsFor(transport)) {
      for (const [name] of text.matchAll(/marklayer_[a-z_]+/g)) expect(served).toContain(name);
    }
  },
);
