// The Anthropic API key of the assistant. The credential store of the system
// keeps it (Bun.secrets: the Keychain on macOS), never a file. A person sets
// and removes it in Settings.

import { secrets } from 'bun';

const ENTRY = { service: 'Sukulinja', name: 'anthropic-api-key' };

export interface KeyStore {
  get: () => Promise<string | null>;
  set: (key: string) => Promise<void>;
  remove: () => Promise<void>;
}

// The credential store of the system. When the app cannot reach it (no keyring
// on a Linux server), it reads as a store with no key.
export function systemKeyStore(): KeyStore {
  return {
    async get() {
      try {
        return await secrets.get(ENTRY);
      } catch {
        return null;
      }
    },
    async set(key) {
      await secrets.set({ ...ENTRY, value: key });
    },
    async remove() {
      try {
        await secrets.delete(ENTRY);
      } catch {
        // No key was kept, or there is no store. In both cases, no key is left.
      }
    }
  };
}

// A key kept in memory, for tests.
export function memoryKeyStore(initial: string | null = null): KeyStore {
  let key = initial;
  return {
    async get() {
      return await Promise.resolve(key);
    },
    async set(value) {
      key = value;
      await Promise.resolve();
    },
    async remove() {
      key = null;
      await Promise.resolve();
    }
  };
}
