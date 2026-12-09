import { cycleTheme, theme } from '@ext/lib/prefs';
import { MonitorCog, Moon, Sun } from 'lucide-preact';
import { capture } from './analytics';

/** One lookup rather than two parallel ternaries, so a theme cannot gain an icon without a name. */
export const THEMES = {
  system: { Icon: MonitorCog, label: 'System' },
  dark: { Icon: Moon, label: 'Dark' },
  light: { Icon: Sun, label: 'Light' },
};

/** Every door to the theme cycle: the bar button and ⌘K count the same event. */
export function switchTheme() {
  cycleTheme();
  capture('theme_changed', { theme: theme.value });
}
