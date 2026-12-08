import { signal } from '@preact/signals';
import type * as Real from '../../lib/pin-drag';

// Widget stand-in, for size: the drag pushed the bundle over budget, and a visitor's
// identity lasts one page load, so there is rarely a pin of theirs left to move.

export const canMovePin: typeof Real.canMovePin = () => false;
export const dropPinOnPage: typeof Real.dropPinOnPage = () => {};

const still = signal(null);
export const usePinDrag: typeof Real.usePinDrag = () => ({ offset: still, onClickCapture: () => {} });
