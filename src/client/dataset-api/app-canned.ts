// An AppApi for tests that answers each call with what the test gives it
// for that name, or with nothing much. It keeps no rules. It records each
// call, by name and arguments, so a test can tell what was asked.

import type { AppApi } from './app';

export interface CannedAppApi extends AppApi {
  calls: Array<{ name: keyof AppApi; args: unknown[] }>;
}

const NO_STORAGE = { cap: 0, used: 0, kept: 0, caps: [] };
const NO_KEY = { source: null };

export function cannedAppApi(answers: Partial<AppApi> = {}): CannedAppApi {
  const calls: CannedAppApi['calls'] = [];
  const defaults: AppApi = {
    parishes: async () => await Promise.resolve([]),
    findParishArchives: async () => await Promise.resolve([]),
    addParish: async () => {
      await Promise.resolve();
    },
    removeParish: async () => {
      await Promise.resolve();
    },
    linkSpelling: async () => {
      await Promise.resolve();
    },
    churchBooks: async () => await Promise.resolve([]),
    startDownload: async () => {
      await Promise.resolve();
    },
    stopDownload: async () => {
      await Promise.resolve();
    },
    removeVolume: async () => {
      await Promise.resolve();
    },
    offload: async () => {
      await Promise.resolve();
    },
    isOffloaded: async () => await Promise.resolve(false),
    offloadFrees: async () => await Promise.resolve(null),
    storage: async () => await Promise.resolve(NO_STORAGE),
    setStorageCap: async () => await Promise.resolve(NO_STORAGE),
    clearStorage: async () => await Promise.resolve(NO_STORAGE),
    offloadFolder: async () => await Promise.resolve(null),
    chooseOffloadFolder: async () => await Promise.resolve(null),
    clearOffloadFolder: async () => await Promise.resolve(null),
    assistantKey: async () => await Promise.resolve(NO_KEY),
    setAssistantKey: async () => await Promise.resolve(NO_KEY),
    removeAssistantKey: async () => await Promise.resolve(NO_KEY)
  };
  const given = { ...defaults, ...answers };
  const api = Object.fromEntries(
    Object.entries(given).map(([name, answer]) => [
      name,
      async (...args: unknown[]) => {
        calls.push({ name: name as keyof AppApi, args });
        return await (answer as (...a: unknown[]) => Promise<unknown>)(...args);
      }
    ])
  ) as unknown as AppApi;
  return { ...api, calls };
}
