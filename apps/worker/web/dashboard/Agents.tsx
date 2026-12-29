import { geist } from '@ext/lib/geist';
import { useCopyToClipboard } from '@ext/lib/useCopy';
import { cn } from '@marklayer/ui/cn';
import { agentEndpoint, agents, disconnectAgent } from './session';

const connectCommand = (url: string) => `claude mcp add --transport http marklayer ${url}`;

/** One connection for every board, as against a share link's own `/mcp`. Hidden while the server has it off. */
export function Agents() {
  const { copied, copy } = useCopyToClipboard({ resetMs: 1600 });
  const url = agentEndpoint.value;
  if (!url) return null;
  const command = connectCommand(url);
  return (
    <section class="mt-region flex flex-col gap-group rounded-xl border border-(--ds-gray-alpha-400) bg-(--ds-background-100) p-panel">
      <div class="flex flex-col gap-bond">
        <h2 class="text-ui tracking-ui font-semibold text-(--ds-gray-1000)">Connect an agent</h2>
        <p class="text-meta leading-body text-(--ds-gray-900)">
          One connection for all your boards. Your agent opens a page here for you to approve.
        </p>
      </div>
      <div class="flex items-center gap-item">
        <code class="text-meta min-w-0 flex-1 truncate rounded-md bg-(--ds-gray-alpha-100) px-item py-bond text-(--ds-gray-1000)">
          {command}
        </code>
        <button type="button" class={cn(geist.actionBtn, geist.ctlIdle, 'mx-0')} onClick={() => copy(command)}>
          {copied.value ? 'Copied' : 'Copy command'}
        </button>
      </div>
      {agents.value.length > 0 && (
        <ul class="divide-y divide-(--ds-gray-alpha-400) border-t border-(--ds-gray-alpha-400)">
          {agents.value.map((agent) => (
            <li key={agent.id} class="flex items-center gap-group py-item">
              <span class="text-meta min-w-0 flex-1 truncate text-(--ds-gray-1000)">{agent.name}</span>
              <span class="text-meta tabular-nums whitespace-nowrap text-(--ds-gray-900)">
                Connected{' '}
                {new Date(agent.createdAt * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
              </span>
              <button
                type="button"
                aria-label={`Disconnect ${agent.name}`}
                class={cn(geist.actionBtn, geist.actionBtnDanger, 'mx-0')}
                onClick={() => void disconnectAgent(agent.id)}
              >
                Disconnect
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
