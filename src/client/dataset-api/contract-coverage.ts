// Test support: which operations each test file asks of the served
// dataset, besides contract.test.ts. contract.test.ts checks that every
// operation is asked there or in one of these files. Each file listed
// checks in its last test that it asked the operations listed for it.

import type { OperationName } from '@/common/operations';

export const ASKED_ELSEWHERE = {
  'contract-tree': [
    'addRelative',
    'editPerson',
    'unlink',
    'move',
    'deletePerson',
    'copyToNewDataset'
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
  'place-entry': ['entryOffers'],
  'entry-edit': ['retext', 'uncite'],
  'proposal': ['applyProposal']
} as const satisfies Record<string, readonly OperationName[]>;

// Gathers the operations a file's served datasets were asked, over all of
// its tests.
export function askedTally() {
  const asked = new Set<string>();
  return {
    asked,
    add(served: { asked: Set<string> } | null) {
      for (const name of served?.asked ?? []) asked.add(name);
    },
    // The operations listed for the file that it never asked.
    missing(file: keyof typeof ASKED_ELSEWHERE) {
      return ASKED_ELSEWHERE[file].filter((name) => !asked.has(name));
    }
  };
}
