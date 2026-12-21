import { useEffect, useRef } from 'preact/hooks';
import { color, lineWidth } from '../lib/prefs';
import { TEXT_FONT_STACK, TEXT_LINE_HEIGHT, textFontSize } from '../lib/text-op';

/** The text tool's input. Each host positions it: fixed over the host page, absolute in the web viewer. */
export function TextInput({
  class: cls,
  name,
  left,
  top,
  zIndex,
  onCommit,
}: {
  class: string;
  name?: string;
  left: number;
  top: number;
  zIndex?: number;
  onCommit: (text: string) => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const fontSize = textFontSize(lineWidth.value);

  useEffect(() => {
    ref.current?.focus();
  }, []);

  return (
    <textarea
      name={name}
      ref={ref}
      class={cls}
      style={{
        left,
        top,
        fontSize: `${fontSize}px`,
        lineHeight: TEXT_LINE_HEIGHT,
        color: color.value,
        fontFamily: TEXT_FONT_STACK,
        minWidth: '40px',
        minHeight: `${fontSize * TEXT_LINE_HEIGHT}px`,
        caretColor: color.value,
        fieldSizing: 'content',
        zIndex,
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          onCommit(e.currentTarget.value.trim());
        } else if (e.key === 'Escape') {
          e.preventDefault();
          onCommit('');
        }
      }}
      onBlur={(e) => {
        onCommit(e.currentTarget.value.trim());
      }}
      placeholder="Type here…"
    />
  );
}
