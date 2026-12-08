// Each listed file checks in its last test that it called its listed
// operations.

import type { OperationName } from '@/shared/operations';

export const ASKED_ELSEWHERE = {
  'contract-tree': [
    'addRelative',
    'editPerson',
    'unlink',
    'move',
    'deletePerson',
    'copyToNewDataset',
    'syncFrom'
  ],
  'contract-pages': [
    'volumePages',
    'setImagePage',
    'clearVolumePages',
    'markPages'
  ],
  'contract-books': [
    'archives',
    'archiveCitations',
    'bookList',
    'volumesView',
    'listBook',
    'unlistBook',
    'personBooks',
    'volumeChoices',
    'findAllOnImage',
    'surveyPages',
    'locateVolume'
  ],
  'contract-photos': [
    'relate',
    'unrelate',
    'describePhoto',
    'movePhoto',
    'replacePhoto'
  ],
  'place-entry': ['entryOffers', 'placeEntry'],
  'entry-edit': ['retext', 'uncite'],
  'proposal': ['applyProposal']
} as const satisfies Record<string, readonly OperationName[]>;

export function askedTally() {
  const asked = new Set<string>();
  return {
    asked,
    add(served: { asked: Set<string> } | null) {
      for (const name of served?.asked ?? []) asked.add(name);
    },
    // The listed operations of the file that it never called.
    missing(file: keyof typeof ASKED_ELSEWHERE) {
      return ASKED_ELSEWHERE[file].filter((name) => !asked.has(name));
    }
  };
}
