// The key of the assistant, outside a dataset (common/operations/app.ts). The
// operations tell if a key exists, and keep or remove the key in the credential
// store. They never send the key back.

import type { AppOperations } from '@/common/operations';
import type { AssistantKeyStatus } from '@/common/types';

import { Refusal } from '../operations';
import type { Handlers } from '../operations';
import type { KeyStore } from './key';

// The environment variables that give credentials when no key is kept.
export const ENVIRONMENT_KEYS = [
  'ANTHROPIC_API_KEY',
  'ANTHROPIC_AUTH_TOKEN',
  'OPENROUTER_API_KEY'
] as const;

// Tells if a key is kept. Else it tells if the environment gives credentials.
export async function keyStatus(store: KeyStore): Promise<AssistantKeyStatus> {
  if ((await store.get()) !== null) return { source: 'saved' };
  const fromEnv = ENVIRONMENT_KEYS.some((n) => process.env[n] !== undefined);
  return { source: fromEnv ? 'environment' : null };
}

export type KeyOperations = Pick<
  AppOperations,
  'assistantKey' | 'setAssistantKey' | 'removeAssistantKey'
>;

// Each operation answers with the new status.
export function keyOperations(store: KeyStore): Handlers<KeyOperations> {
  return {
    assistantKey: async () => await keyStatus(store),
    async setAssistantKey({ key }) {
      try {
        await store.set(key);
      } catch {
        throw new Refusal(500, "The system's key store couldn't keep the key.");
      }
      return await keyStatus(store);
    },
    async removeAssistantKey() {
      await store.remove();
      return await keyStatus(store);
    }
  };
}
