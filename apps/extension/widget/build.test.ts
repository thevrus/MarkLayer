import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Gzipped at Bun's default level. Raise it deliberately, naming the feature in the commit.
const GZ_BUDGET = 81_920;

const FORBIDDEN = [
  // Identity in a customer's localStorage: a visitor's is one page load long.
  'ml-username',
  'ml-usercolor',
  'ml-clientid',
  // Extension and fx code that only reaches the bundle through a capability it must not have.
  'browser.runtime',
  'createOscillator',
  'idb-keyval',
];

describe('the widget bundle', () => {
  const out = mkdtempSync(join(tmpdir(), 'marklayer-widget-'));
  let app = '';
  // Every chunk, the lazy ones included: a forbidden import can land in any of them.
  let all = '';

  beforeAll(async () => {
    const proc = Bun.spawn(['bun', 'widget/build.ts', out], {
      cwd: join(import.meta.dir, '..'),
      // `bun test` sets NODE_ENV=test, which would measure a build nobody ships.
      env: { ...process.env, NODE_ENV: 'production' },
      stdout: 'ignore',
      stderr: 'pipe',
    });
    const [stderr, code] = await Promise.all([new Response(proc.stderr).text(), proc.exited]);
    if (code !== 0) throw new Error(`widget build failed:\n${stderr}`);
    const chunks = readdirSync(join(out, 'widget')).map((f) => ({
      name: f,
      code: readFileSync(join(out, 'widget', f), 'utf8'),
    }));
    const entry = chunks.find((c) => c.name.startsWith('app-'));
    if (!entry) throw new Error('widget build wrote no app chunk');
    app = entry.code;
    all = chunks.map((c) => c.code).join('\n');
  }, 60_000);

  afterAll(() => rmSync(out, { recursive: true, force: true }));

  test('stays in budget', () => {
    expect(Bun.gzipSync(app).length).toBeLessThanOrEqual(GZ_BUDGET);
  });

  test('carries compat, without which Preact 11 drops the px from every numeric position', () => {
    expect(app).toMatch(/\+= ?[`'"]px[`'"]/);
  });

  test('scopes Tailwind to the widget graph', () => {
    // `cursor-move` is used only by InspectorLayer; `animate-spin` by CommentPinCard, which ships.
    expect(app).toContain('.animate-spin');
    expect(app).not.toContain('.cursor-move');
  });

  test.each(FORBIDDEN)('carries no %s', (needle) => {
    expect(all).not.toContain(needle);
  });
});
