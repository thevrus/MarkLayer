import { useSignal } from '@preact/signals';
import { track } from '../lib/analytics';
import { pushOp } from '../lib/ops';
import { color, lineWidth } from '../lib/prefs';
import { toClient, toDoc } from '../lib/scroller';
import { makeTextOp } from '../lib/text-op';
import { activeTool } from '../lib/tool-state';
import { TextInput } from './TextInput';

function TextInputOverlay({ x, y, onCommit }: { x: number; y: number; onCommit: (text: string) => void }) {
  const { x: left, y: top } = toClient({ x, y });
  return (
    <TextInput
      class="fixed bg-transparent border-none outline-none resize-none p-0 m-0 z-2147483647"
      left={left}
      top={top}
      onCommit={onCommit}
    />
  );
}

export function TextLayer() {
  const input = useSignal<{ x: number; y: number } | null>(null);
  const isText = activeTool.value === 'text';
  const cursorActive = isText && !input.value;

  return (
    <>
      <div
        class="fixed inset-0 z-2147483645"
        style={{
          pointerEvents: cursorActive ? 'auto' : 'none',
          cursor: cursorActive ? 'text' : 'default',
        }}
        onClick={(e) => {
          if (!isText) return;
          input.value = toDoc({ x: e.clientX, y: e.clientY });
        }}
      />
      {input.value && (
        <TextInputOverlay
          x={input.value.x}
          y={input.value.y}
          onCommit={(text) => {
            if (!text && input.value) track('text_cancelled');
            else if (input.value) {
              const { x, y } = input.value;
              pushOp(
                makeTextOp({
                  text,
                  x,
                  y,
                  color: color.value,
                  lineWidth: lineWidth.value,
                  viewport: { width: window.innerWidth, height: window.innerHeight },
                }),
              );
            }
            input.value = null;
          }}
        />
      )}
    </>
  );
}
