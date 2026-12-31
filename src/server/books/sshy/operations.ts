// The switch of SSHY and the login of the person there, which Settings shows.

import { astiaRefused } from '@/server/books/astia/refused';
import { Refusal } from '@/server/common/operations';
import type { Handlers } from '@/server/common/operations';
import type { AppOperations } from '@/shared/operations';

import type { Login } from './login';
import type { Sshy } from './sshy';

type SshyOperations = Pick<
  AppOperations,
  'sshyLogin' | 'turnSshy' | 'setSshyLogin' | 'removeSshyLogin'
>;

// `ready` gets a call when the app can start to use SSHY.
export function sshyOperations(
  login: Login,
  sshy: Sshy,
  ready: () => void
): Handlers<SshyOperations> {
  async function status() {
    const user = (await login.get())?.user ?? null;
    return { on: await login.isOn(), user };
  }

  return astiaRefused<SshyOperations>({
    sshyLogin: status,
    async turnSshy({ on }) {
      await login.turn(on);
      const now = await status();
      if (now.user !== null) ready();
      return now;
    },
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
      ready();
      return await status();
    },
    async removeSshyLogin() {
      await login.remove();
      return await status();
    }
  });
}
