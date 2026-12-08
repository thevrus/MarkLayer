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
  agentMutation: 'ml-agent-mutation',
  proxyError: 'ml-proxy-error',
} as const;

export const PARENT_MESSAGE = { scrollSync: 'ml-scroll-sync', scrollTo: 'ml-scroll-to' } as const;

export const AGENT_COMMAND = {
  freeze: 'ml-agent-freeze',
  still: 'ml-agent-still',
  scrollBy: 'ml-agent-scroll-by',
  scrollTo: 'ml-agent-scroll-to',
  reload: 'ml-agent-reload',
} as const;
