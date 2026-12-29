import { expect, test } from 'bun:test';
import { CURSOR_COLORS, FALLBACK_PEER_COLOR, hydrateIdentity, localUser } from './identity';

const luminance = (hex: string) => {
  const [r = 0, g = 0, b = 0] = [1, 3, 5]
    .map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

test('every cursor color holds white text at 4.5:1', () => {
  const tooLight = [...CURSOR_COLORS, FALLBACK_PEER_COLOR].filter((c) => 1.05 / (luminance(c) + 0.05) < 4.5);
  expect(tooLight).toEqual([]);
});

test('a retired color saved in the browser moves to its darker shade, and is saved as that', () => {
  const saves: { color?: string | null }[] = [];
  hydrateIdentity({
    load: () => ({ name: 'Ada', color: '#84cc16', id: 'a1' }),
    save: (identity) => saves.push(identity),
  });
  expect(localUser.color).toBe('#4d7c0f');
  expect(saves.at(-1)?.color).toBe('#4d7c0f');
});

test('a color picked from the current set is kept', () => {
  hydrateIdentity({ load: () => ({ name: 'Ada', color: '#2563eb', id: 'a1' }), save: () => {} });
  expect(localUser.color).toBe('#2563eb');
});
