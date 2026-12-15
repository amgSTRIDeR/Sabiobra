import { defineConfig } from 'wxt';
import { DEV_MANIFEST_KEY } from './manifest-key';

// See PROJECT.md §12.1 for the permission model and §14.1 for the dev setup.
export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'Sabiobra',
    description: 'AI assistant for job applications: job fit, tailored CVs and application texts.',
    // A stable extension ID; whether a store build keeps it is decided before release (S6).
    key: DEV_MANIFEST_KEY,
    permissions: ['activeTab', 'scripting', 'storage', 'sidePanel'],
    // Only for requesting one exact origin at runtime: the Claude API when its key is saved or,
    // later, a form frame. Code never requests the wildcard itself (PROJECT.md §12.1).
    optional_host_permissions: ['https://*/*'],
    // Tabs start without access; the background updates the title per tab.
    action: { default_title: 'Click to allow Sabiobra to read this tab' },
  },
  // Chrome runs on the host and loads the unpacked build; never launch a browser here.
  webExt: { disabled: true },
  dev: {
    server: {
      // Inside the container; docker-compose publishes it on host loopback only.
      host: '0.0.0.0',
      port: 3000,
      // The published port is fixed, so falling back to another port would break HMR.
      strictPort: true,
    },
  },
});
