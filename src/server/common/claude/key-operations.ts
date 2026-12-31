// The key of the assistant, outside a dataset (shared/operations/app.ts). The
// operations tell if a key exists, and keep or remove the key in the credential
// store. They never send the key back.

import type { KeyStore } from '@/server/common/key-store';
import { Refusal } from '@/server/common/operations';
import type { Handlers } from '@/server/common/operations';
import type { AppOperations } from '@/shared/operations';
import type { AssistantKeyStatus } from '@/shared/types';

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

type KeyOperations = Pick<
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
