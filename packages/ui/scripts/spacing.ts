import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { SPACING_STEPS } from '../src/scale.generated';

const root = resolve(import.meta.dir, '../../..');

const SPACE_UTILITY = /^(?:p[xytblrse]?|m[xytblrse]?|gap(?:-[xy])?|space-[xy]|scroll-[mp][xytblrse]?)-(.+)$/;
const POSITION_UTILITY = /^(?:top|right|bottom|left|start|end|inset(?:-[xy])?|translate-[xy])-(.+)$/;
const CSS_SPACING = /\b(?:padding|margin|gap|row-gap|column-gap)(?:-[a-z-]+)?\s*:\s*([^;}{]+)/g;
const TS_SPACING = /\b(?:padding|margin|gap|rowGap|columnGap)(?:[A-Z][a-zA-Z]*)?\s*:\s*['"`]?([^,;}\n'"`]+)/g;
const LENGTH = /(-?\d*\.?\d+)(px|rem)\b/g;

const named = new Set<string>([...SPACING_STEPS, '0', 'auto']);
const stepPx = new Set(
  [
    ...readFileSync(resolve(root, 'packages/tokens/theme.css'), 'utf8').matchAll(/--spacing-[a-z]+:\s*([\d.]+)rem/g),
  ].map(([, rem]) => Number(rem) * 16),
);

/** A length off the 4px grid: `6px`, `0.375rem`. `1px` hairlines are borders, not spacing, so they still fail here. */
function offGrid(value: string): boolean {
  for (const [, n, unit] of value.matchAll(LENGTH)) {
    const px = Number(n) * (unit === 'rem' ? 16 : 1);
    if (px % 4 !== 0) return true;
  }
  return false;
}

/** Why a class breaks the scale, or null. Variants (`sm:`, `hover:`) and `-`/`!` are stripped first. */
export function classProblem(raw: string): string | null {
  const cls = raw.replace(/^.*:/, '').replace(/^!|!$/g, '').replace(/^-/, '');
  const space = SPACE_UTILITY.exec(cls);
  if (space?.[1]) {
    const value = space[1];
    if (named.has(value)) return null;
    if (/^[[(]/.test(value)) {
      if (value.includes('calc(')) return null;
      if (offGrid(value)) return 'arbitrary length off the 4px grid';
      const px = /^\[(\d*\.?\d+)(px|rem)\]$/.exec(value);
      return px && stepPx.has(Number(px[1]) * (px[2] === 'rem' ? 16 : 1))
        ? 'arbitrary length that has a scale name'
        : null;
    }
    if (/^(\d|px$)/.test(value)) return 'spacing must use a scale name';
    if (value === 'reverse') return null;
    // `ml-` is also our own namespace (`ml-ctl`, `ml-navigate`); any other unknown word emits no CSS.
    return cls.startsWith('ml-') ? null : 'unknown spacing name';
  }
  const position = POSITION_UTILITY.exec(cls);
  if (position?.[1]) {
    const value = position[1];
    // Arbitrary positions are one-off geometry (a cursor's spot in the demo), not spacing.
    if (/^\d*\.\d+$/.test(value) || value === 'px') return 'position off the 4px grid';
  }
  return null;
}

function sources(): string[] {
  const out = execFileSync(
    'git',
    [
      'ls-files',
      '--',
      'apps/*.tsx',
      'apps/*.ts',
      'apps/*.astro',
      'apps/*.css',
      'packages/*.tsx',
      'packages/*.ts',
      'packages/*.css',
    ],
    { cwd: root, encoding: 'utf8' },
  );
  return out
    .split('\n')
    .filter(
      (f) =>
        f &&
        // The landing samples are an invented client's artwork, not our interface.
        !f.startsWith('apps/worker/scripts/samples/') &&
        !/\.(test|spec)\.tsx?$|\.d\.ts$|\.generated\.ts$|\/generated\.ts$|\/scripts\/spacing\.ts$/.test(f),
    );
}

/** `file:line  token  reason` for every off-scale spacing in tracked source. */
export function spacingOffenders(): string[] {
  const found: string[] = [];
  for (const file of sources()) {
    const lines = readFileSync(resolve(root, file), 'utf8').split('\n');
    const isCss = file.endsWith('.css');
    lines.forEach((line, i) => {
      const at = `${file}:${i + 1}`;
      for (const token of line.split(/[\s"'`{}; ]+/)) {
        const problem = token && classProblem(token);
        if (problem) found.push(`${at}  ${token}  ${problem}`);
      }
      // Kebab-case CSS also hides in strings: server-rendered HTML, injected scripts, Astro <style>.
      const declarations = isCss
        ? line.matchAll(CSS_SPACING)
        : [...line.matchAll(TS_SPACING), ...line.matchAll(CSS_SPACING)];
      for (const [, value] of declarations) {
        if (value && offGrid(value)) found.push(`${at}  ${value.trim()}  length off the 4px grid`);
        else if (value && !isCss && /^\s*-?\d*\.?\d+\s*$/.test(value) && Number(value) % 4 !== 0) {
          found.push(`${at}  ${value.trim()}  length off the 4px grid`);
        }
      }
    });
  }
  return found;
}

if (import.meta.main) {
  const found = spacingOffenders();
  console.log(found.join('\n'));
  console.log(`${found.length} off-scale`);
}
