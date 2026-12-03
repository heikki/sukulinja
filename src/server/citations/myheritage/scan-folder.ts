import type { Database } from 'bun:sqlite';

import type { Astia } from '../astia/astia';
import type { Parishes } from '../astia/parishes';
import type { Images } from '../images';
import type { VolumeFacts } from '../volume-facts';
import { openPins } from './pins/pins';
import { openRecordLinks } from './pins/record-links';
import { referencesOf } from './references';
import { openScans } from './scans';

// The module reads its Volume facts one time for all datasets. It adds the
// Conversions and Matches of each dataset, and the parishes.
export function openScanFolder(
  facts: VolumeFacts,
  options: { astia: Astia; parishes: Parishes; images: Images }
) {
  const { astia, parishes, images } = options;

  function pinsOf(db: Database) {
    return openPins(facts, openRecordLinks(db));
  }

  return {
    scans: (db: Database) =>
      openScans({ pins: pinsOf(db), astia, parishes, images }),

    references: (db: Database) =>
      referencesOf(openScans({ pins: pinsOf(db), astia, parishes, images }), {
        db,
        links: openRecordLinks(db)
      }),

    // A switch to a new filming leaves out all of them in the same way.
    async kept(dbs: Database[]) {
      const linked = dbs.map((db) => pinsOf(db).linkedPins());
      return [await facts.kept(), ...linked];
    }
  };
}
