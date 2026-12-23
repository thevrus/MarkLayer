import type * as Real from '../../lib/pin-shot';

// Widget stand-in, for size: `initHost` gives it no `capture`, so a shot is never taken.

export const snapshotPin: typeof Real.snapshotPin = () => Promise.resolve(null);
