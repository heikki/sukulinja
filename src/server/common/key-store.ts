// A secret of the person, such as the Anthropic API key of the assistant. The
// credential store of the system keeps it (Bun.secrets: the Keychain on macOS),
// never a file. A person sets and removes it in Settings.

import { secrets } from 'bun';

const SERVICE = 'Sukulinja';

type SecretName = 'anthropic-api-key' | 'sshy-login';

export interface KeyStore {
  get: () => Promise<string | null>;
  set: (key: string) => Promise<void>;
  remove: () => Promise<void>;
}

// When the app cannot reach it (no keyring on a Linux server), it reads as a
// store with no key.
export function systemKeyStore(name: SecretName): KeyStore {
  const entry = { service: SERVICE, name };
  return {
    async get() {
      try {
        return await secrets.get(entry);
      } catch {
        return null;
      }
    },
    async set(key) {
      await secrets.set({ ...entry, value: key });
    },
    async remove() {
      try {
        await secrets.delete(entry);
      } catch {
        // No key was kept, or there is no store. In both cases, no key is left.
      }
    }
  };
}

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
