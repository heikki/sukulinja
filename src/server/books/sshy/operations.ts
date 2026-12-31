// The login of the person at SSHY, which Settings keeps.

import { astiaRefused } from '@/server/books/astia/refused';
import { Refusal } from '@/server/common/operations';
import type { Handlers } from '@/server/common/operations';
import type { AppOperations } from '@/shared/operations';

import type { Login } from './login';
import type { Sshy } from './sshy';

type SshyOperations = Pick<
  AppOperations,
  'sshyLogin' | 'setSshyLogin' | 'removeSshyLogin'
>;

// `signedIn` gets a call after each new login.
export function sshyOperations(
  login: Login,
  sshy: Sshy,
  signedIn: () => void
): Handlers<SshyOperations> {
  async function status() {
    return { user: (await login.get())?.user ?? null };
  }

  return astiaRefused<SshyOperations>({
    sshyLogin: status,
    // The app keeps only a login that SSHY accepts.
    async setSshyLogin(given) {
      if (!(await sshy.accepts(given))) {
        throw new Refusal(400, "SSHY didn't accept the username and password.");
      }
      try {
        await login.set(given);
      } catch {
        throw new Refusal(
          500,
          "The system's key store couldn't keep the login."
        );
      }
      signedIn();
      return await status();
    },
    async removeSshyLogin() {
      await login.remove();
      return await status();
    }
  });
}
