// The username and the password of a member of SSHY. The person gives them in
// Settings. Without them, the app asks SSHY for nothing.

import type { KeyStore } from '@/server/common/key-store';
import { trusted } from '@/shared/trusted';

import type { SshyLogin } from './sshy';

function read(kept: string | null) {
  if (kept === null) return null;
  try {
    return trusted<SshyLogin>(JSON.parse(kept));
  } catch {
    // A person gives the login again.
    return null;
  }
}

// The module reads the credential store one time, because only the app changes
// the login.
export function openLogin(store: KeyStore) {
  let login: Promise<SshyLogin | null> | null = null;
  let changes = 0;

  function now(value: SshyLogin | null) {
    login = Promise.resolve(value);
    changes += 1;
  }

  return {
    async get() {
      login ??= store.get().then(read);
      return await login;
    },
    async set(value: SshyLogin) {
      await store.set(JSON.stringify(value));
      now(value);
    },
    async remove() {
      await store.remove();
      now(null);
    },
    // It changes when the login changes.
    stamp: () => changes
  };
}

export type Login = ReturnType<typeof openLogin>;
