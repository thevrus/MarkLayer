import { FRAME_AGENT_JS } from './frame-agent.gen';

/** The frame agent, told which origin it reports to and obeys. Origins hold no `"` or `&`, but escape anyway. */
export const frameAgentScript = ({ selfOrigin }: { selfOrigin: string }): string =>
  `<script data-ml-origin="${selfOrigin.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}">${FRAME_AGENT_JS}</script>`;
