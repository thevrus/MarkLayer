import { describe, expect, test } from 'bun:test';
import { isClaudeAppUrl } from './claude-app';

describe('isClaudeAppUrl', () => {
  test('flags artifact links on claude.ai and claude.site', () => {
    expect(isClaudeAppUrl('https://claude.ai/public/artifacts/0b1c')).toBe(true);
    expect(isClaudeAppUrl('https://Claude.AI/artifact/abc')).toBe(true);
    expect(isClaudeAppUrl('https://claude.site/artifacts/abc')).toBe(true);
    expect(isClaudeAppUrl('https://www.claudeusercontent.com/artifact/published')).toBe(true);
  });

  test('leaves look-alike and unparseable urls alone', () => {
    // claude.com is the marketing site, which proxies fine.
    expect(isClaudeAppUrl('https://claude.com/')).toBe(false);
    expect(isClaudeAppUrl('https://notclaude.ai/x')).toBe(false);
    expect(isClaudeAppUrl('nonsense')).toBe(false);
  });
});
