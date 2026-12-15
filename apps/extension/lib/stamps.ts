import { renderSvgFromPool, STAMPS_AVATARS } from '@winkfold/avatars/core';

// `core`, not the `stamps` entry: that one also builds a React component, whose Preact
// would split out of Avatar's lazy chunk into a shared one of its own.
export { STAMPS_AVATARS };

/** The SVG for face `face` of `FACE_COUNT` (see faces.ts). */
export const renderStamp = ({ face, ...options }: { face: number } & Parameters<typeof renderSvgFromPool>[1]) =>
  renderSvgFromPool(STAMPS_AVATARS, { ...options, avatar: STAMPS_AVATARS[face]?.id, variant: 'stamps' });
