/**
 * One `srcset` entry: its URL, then its descriptor. A URL ends at whitespace, or at a comma that ends it, so the
 * comma inside `data:image/avif;base64,…` or a `w_300,h_200` path is part of the address.
 * The injected image shim inlines this same pattern (`inject/fetch-shim.ts`).
 */
export const SRCSET_ENTRY = /([^\s,](?:\S*[^\s,])?)([^,]*)/g;

export const rewriteSrcset = ({ srcset, url }: { srcset: string; url: (value: string) => string | null }): string =>
  srcset.replace(SRCSET_ENTRY, (_, address: string, descriptor: string) => (url(address) || address) + descriptor);
