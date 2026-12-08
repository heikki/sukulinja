// The browser that opens a link to the web (shared/operations/app.ts). The
// setting is in `settings.local.json`. The window of the app reads it at each
// link (server/index.ts).

import type { AppOperations } from '@/shared/operations';
import type { LinkBrowser } from '@/shared/types';

import { readSettings, saveSetting } from './install-settings';
import type { Handlers } from './operations';

const KEY = 'linkBrowser';

// A missing or unknown value is the default browser.
export async function linkBrowser(settingsFile: string): Promise<LinkBrowser> {
  const { [KEY]: saved } = await readSettings(settingsFile);
  return saved === 'safari' ? 'safari' : 'default';
}

type LinkOperations = Pick<AppOperations, 'linkBrowser' | 'setLinkBrowser'>;

export function linkOperations(settingsFile: string): Handlers<LinkOperations> {
  return {
    linkBrowser: async () => await linkBrowser(settingsFile),
    async setLinkBrowser({ browser }) {
      await saveSetting(settingsFile, KEY, browser);
      return await linkBrowser(settingsFile);
    }
  };
}

// The command that opens the link, or null for the default browser of the
// system. Only macOS has Safari.
export function openCommand(
  url: string,
  browser: LinkBrowser,
  platform: string = process.platform
) {
  if (browser !== 'safari' || platform !== 'darwin') return null;
  return ['open', '-a', 'Safari', url];
}
