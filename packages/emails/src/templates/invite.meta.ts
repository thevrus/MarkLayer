/**
 * Everything about this email that is not JSX. See sign-in.meta.ts for why
 * this is kept apart from invite.tsx.
 */
export const id = 'invite';

export const subject = 'Someone invited you to an annotation on MarkLayer';

/** Substituted at send time. Build-time rendering means no data is available yet. */
export const PLACEHOLDER = { link: '{{link}}' } as const;

export const text = [
  'You’re invited to an annotation',
  '',
  'Someone marked up a page and shared it with you. Open this address to see it:',
  PLACEHOLDER.link,
  '',
  'Not expecting this? Just ignore this email.',
  '',
  'MarkLayer · marklayer.app',
].join('\n');
