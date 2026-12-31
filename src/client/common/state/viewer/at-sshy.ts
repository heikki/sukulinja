import { signal } from '@lit-labs/signals';

import type { DatasetApi } from '@/client/common/data/dataset-api';
import { Latest } from '@/client/common/state/store';
import type { Readable } from '@/client/common/state/store';
import type { AtSshy } from '@/shared/types';

// The shown Volume at SSHY, when its Images come from there. `at` is null for a
// Volume of Astia. `problem` tells why an Image did not come, in the words of
// the app: for example, that SSHY refused the login.
export function atSshyOf(api: DatasetApi, shownId: () => string | undefined) {
  const at = signal<AtSshy | null>(null);
  const problem = signal<string | null>(null);
  // True when the app told that the Images come from Astia.
  let fromAstia = false;
  const astiaReq = new Latest();
  const imageReq = new Latest();

  function forget() {
    astiaReq.stop();
    imageReq.stop();
    fromAstia = false;
    at.set(null);
    problem.set(null);
  }

  return {
    at: at as Readable<AtSshy | null>,
    problem: problem as Readable<string | null>,
    forget,
    // The app told whether the Images of the Volume come from SSHY. If they do,
    // it asks Astia whether it has digitized the Volume since.
    async known(volumeId: string, sshy: boolean) {
      fromAstia = !sshy;
      if (!sshy) return;
      at.set({ astiaHas: false });
      const answer = await astiaReq.run(
        async (signal) => await api.atSshy({ volumeId }, signal)
      );
      if (answer === null || answer === undefined) return;
      if (shownId() === volumeId) at.set(answer);
    },
    clearProblem() {
      imageReq.stop();
      problem.set(null);
    },
    // The first use of a Volume can fail before the app knows its source. So
    // the reason is asked for then too.
    async imageFailed(image: number) {
      const volumeId = shownId();
      if (volumeId === undefined || fromAstia) return;
      const why = await imageReq.run(
        async (signal) => await api.imageProblem(volumeId, image, signal)
      );
      if (why !== undefined) problem.set(why);
    }
  };
}
