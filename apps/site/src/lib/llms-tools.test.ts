import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { TOOL_CATALOG } from '@marklayer/types/tools';

/** The count is spelled out in both agent files; a tool added to the catalog without updating them used to sail through (Redact did). */
const COUNT_WORDS = [
  'Zero',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
  'Twenty',
];

const rows = Object.values(TOOL_CATALOG);
const countWord = COUNT_WORDS[rows.length];

const read = (name: string) => readFileSync(new URL(`../content/agent/${name}`, import.meta.url), 'utf8');

describe('agent llms tool lists', () => {
  test('llms.txt names every catalog tool under the right count', () => {
    const body = read('llms.txt');
    expect(body).toContain(`${countWord} annotation tools`);
    for (const row of rows) expect(body.toLowerCase()).toContain(row.label.toLowerCase());
  });

  test('llms-full.txt names every catalog tool under the right count', () => {
    const body = read('llms-full.txt');
    expect(body).toContain(`${countWord} tools, each bound`);
    for (const row of rows) expect(body.toLowerCase()).toContain(row.label.toLowerCase());
  });
});
