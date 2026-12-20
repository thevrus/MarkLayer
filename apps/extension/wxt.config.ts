import preact from '@preact/preset-vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'wxt';

export default defineConfig({
  vite: () => ({
    plugins: [preact(), tailwindcss()],
  }),
  manifest: {
    name: 'MarkLayer — Webpage Annotator & Visual Feedback Tool',
    description:
      'Free open-source webpage annotator. Mark up any page, share a link, no account needed. Hand feedback to AI agents via MCP.',
    action: {},
    // Alt+Shift+M clicks the toolbar icon, which activates the overlay. Not
    // Command+Shift+M: Chrome keeps that for switching profiles.
    commands: {
      _execute_action: {
        suggested_key: { default: 'Alt+Shift+M', mac: 'Alt+Shift+M' },
        description: 'Annotate this page',
      },
    },
    permissions: ['activeTab', 'scripting', 'contextMenus'],
  },
  hooks: {
    'build:manifestGenerated': (_, manifest) => {
      // Fix web_accessible_resources: set matches to <all_urls> so CSS loads on any tab
      for (const entry of manifest.web_accessible_resources ?? []) {
        if (typeof entry === 'object' && entry.matches?.length === 0) {
          entry.matches = ['<all_urls>'];
        }
      }
      // MV2 names the toolbar-click command `_execute_browser_action`; WXT
      // passes `_execute_action` through untouched, so Firefox would drop it.
      const actionCommand = manifest.commands?._execute_action;
      if (actionCommand && manifest.manifest_version === 2 && manifest.commands) {
        delete manifest.commands._execute_action;
        manifest.commands._execute_browser_action = actionCommand;
      }
    },
  },
});
