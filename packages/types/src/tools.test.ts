import { describe, expect, test } from 'bun:test';
import { TOOL_CATALOG } from './tools';

/** Tools whose name alone doesn't say what happens when you pick them. A self-evident tool gaining a hint should be a deliberate edit to this list. */
const HINTED = ['area', 'comment', 'guide', 'inspect', 'measure', 'multiInspect', 'redact', 'selection'];

/** Words nearly every tool's copy uses, so matching one would match the whole palette. A specific word (`region`, `ruler`) is fine when one tool owns it. */
const FLOOD_WORDS = ['page', 'tool'];

describe('TOOL_CATALOG hints and aliases', () => {
  test('only the non-obvious tools carry a hint', () => {
    const hinted = Object.entries(TOOL_CATALOG)
      .filter(([, row]) => row.hint !== undefined)
      .map(([id]) => id)
      .sort();
    expect(hinted).toEqual(HINTED);
  });

  test('a hint is one short plain line, not marketing copy', () => {
    for (const [id, row] of Object.entries(TOOL_CATALOG)) {
      if (!row.hint) continue;
      const words = row.hint.split(/\s+/);
      expect(words.length, id).toBeGreaterThanOrEqual(3);
      expect(words.length, id).toBeLessThanOrEqual(9);
      expect(row.hint.endsWith('.'), id).toBe(false);
    }
  });

  test('aliases are single search words, never sentences or flood words', () => {
    for (const [id, row] of Object.entries(TOOL_CATALOG)) {
      if (!row.aliases) continue;
      for (const token of row.aliases.split(/\s+/)) {
        expect(token, `${id}: ${token}`).toMatch(/^[a-z-]+$/);
        expect(FLOOD_WORDS.includes(token), `${id}: ${token}`).toBe(false);
      }
    }
  });

  test('the synonyms a user would actually type are present', () => {
    const tokens = (id: keyof typeof TOOL_CATALOG) => (TOOL_CATALOG[id].aliases ?? '').split(/\s+/);
    expect(tokens('rectangle')).toEqual(expect.arrayContaining(['box', 'square']));
    expect(tokens('redact')).toEqual(expect.arrayContaining(['blackout', 'censor', 'blur', 'hide']));
    expect(tokens('guide')).toEqual(expect.arrayContaining(['ruler', 'align']));
    expect(tokens('inspect')).toEqual(expect.arrayContaining(['css', 'selector', 'agent']));
  });
});
