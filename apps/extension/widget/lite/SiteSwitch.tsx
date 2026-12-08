import type * as Real from '../../components/SiteSwitch';

// Widget stand-in, for size: a widget joins one page's room, so Base UI's Switch stays out.

export const SiteSwitch: typeof Real.SiteSwitch = () => null;

export const scopeFor: typeof Real.scopeFor = () => undefined;
