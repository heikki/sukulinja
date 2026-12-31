// The switch of SSHY in Settings, and the username and the password of a member.
// While the switch is off, or without a login, the app asks SSHY for nothing.
// The switch is in `settings.local.json`, and it is off at first. The login
// stays in the credential store while the switch is off.

import {
  readSettings,
  saveSetting,
  settingsFileOf
} from '@/server/common/install-settings';
import type { KeyStore } from '@/server/common/key-store';
import { trusted } from '@/shared/trusted';

import type { SshyLogin } from './sshy';

const KEY = 'sshy';

function read(kept: string | null) {
  if (kept === null) return null;
  try {
    return trusted<SshyLogin>(JSON.parse(kept));
  } catch {
    // A person gives the login again.
    return null;
  }
}

// The module reads the switch and the credential store one time, because only
// the app changes them. While the switch is off, it does not read the store.
export function openLogin(store: KeyStore, root: string) {
  const settingsFile = settingsFileOf(root);
  let on: Promise<boolean> | null = null;
  let login: Promise<SshyLogin | null> | null = null;
  let changes = 0;

  async function isOn() {
    on ??= readSettings(settingsFile).then(
      ({ [KEY]: saved }) => saved === true
    );
    return await on;
  }

  async function turn(value: boolean) {
    await saveSetting(settingsFile, KEY, value);
    on = Promise.resolve(value);
    changes += 1;
  }

  function now(value: SshyLogin | null) {
    login = Promise.resolve(value);
    changes += 1;
  }

  return {
    isOn,
    turn,
    // The result is null also while the switch is off.
    async get() {
      if (!(await isOn())) return null;
      login ??= store.get().then(read);
      return await login;
    },
    // A new login also turns the switch on.
    async set(value: SshyLogin) {
      await store.set(JSON.stringify(value));
      now(value);
      if (!(await isOn())) await turn(true);
    },
    async remove() {
      await store.remove();
      now(null);
    },
    // It changes when the switch or the login changes.
    stamp: () => changes
  };
}

export type Login = ReturnType<typeof openLogin>;
