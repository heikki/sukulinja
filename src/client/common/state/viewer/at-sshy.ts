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
  const astiaReq = new Latest();
  const imageReq = new Latest();

  function forget() {
    astiaReq.stop();
    imageReq.stop();
    at.set(null);
    problem.set(null);
  }

  return {
    at: at as Readable<AtSshy | null>,
    problem: problem as Readable<string | null>,
    forget,
    // The Images of the Volume come from SSHY. The app asks Astia whether it
    // has digitized the Volume since.
    async found(volumeId: string) {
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
    async imageFailed(image: number) {
      const volumeId = shownId();
      if (volumeId === undefined || at.get() === null) return;
      const why = await imageReq.run(
        async (signal) => await api.imageProblem(volumeId, image, signal)
      );
      if (why !== undefined) problem.set(why);
    }
  };
}
