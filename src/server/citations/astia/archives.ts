// Finds the Astia archive that holds a Volume. The archive tells the parish of
// the Volume.

import { AstiaError } from './astia';
import type { Astia } from './astia';

// The archive that holds the Volume. The function looks in `archives` in order.
// An archive that is already crawled costs no request. The result is null when
// no archive holds the Volume. The function skips an archive that it cannot
// read. It throws that error only when it finds the Volume nowhere else.
export async function archiveAmong(
  astia: Astia,
  volumeId: string,
  archives: string[]
) {
  let failed: AstiaError | null = null;
  for (const archive of archives) {
    try {
      // eslint-disable-next-line no-await-in-loop -- stop at the first holding it
      const volumes = await astia.archiveVolumes(archive);
      if (volumes.some((v) => v.id === volumeId)) return archive;
    } catch (err) {
      if (!(err instanceof AstiaError)) throw err;
      failed = err;
    }
  }
  if (failed !== null) throw failed;
  return null;
}
