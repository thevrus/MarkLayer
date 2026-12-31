/**
 * The message names alone, with no zod behind them: the frame agent is inlined into every proxied
 * page, and importing a schema module would carry the whole validator in with it.
 */
export const FRAME_MESSAGE = {
  navigate: 'ml-navigate',
  blocked: 'ml-blocked',
  errors: 'ml-errors',
  scroll: 'ml-scroll',
  ready: 'ml-ready',
  key: 'ml-key',
  agentState: 'ml-agent-state',
  agentScroll: 'ml-agent-scroll',
  agentPointer: 'ml-agent-pointer',
  proxyError: 'ml-proxy-error',
  anchorsResolved: 'ml-agent-anchors-resolved',
  picked: 'ml-agent-picked',
  resolved: 'ml-agent-resolved',
  checked: 'ml-agent-checked',
  docPages: 'ml-doc-pages',
  docThumb: 'ml-doc-thumb',
  docVideo: 'ml-doc-video-state',
  demoFailed: 'ml-demo-failed',
  demoQuote: 'ml-demo-quote',
} as const;

export const PARENT_MESSAGE = { scrollSync: 'ml-scroll-sync', scrollTo: 'ml-scroll-to' } as const;

export const AGENT_COMMAND = {
  freeze: 'ml-agent-freeze',
  still: 'ml-agent-still',
  scrollBy: 'ml-agent-scroll-by',
  scrollTo: 'ml-agent-scroll-to',
  hideScrollbars: 'ml-agent-hide-scrollbars',
  anchors: 'ml-agent-anchors',
  pick: 'ml-agent-pick',
  resolve: 'ml-agent-resolve',
  check: 'ml-agent-check',
} as const;

/** What the viewer asks of doc.html itself, which the agent in every proxied page knows nothing about. */
export const DOC_COMMAND = { thumbs: 'ml-doc-thumbs', video: 'ml-doc-video' } as const;
