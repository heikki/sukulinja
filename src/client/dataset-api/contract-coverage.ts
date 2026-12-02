// Test support: the operations that each test file calls on the served dataset,
// other than contract.test.ts. contract.test.ts checks that each operation gets
// a call there or in one of these files. Each listed file checks in its last
// test that it called its listed operations.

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

// Gathers the operations that the served datasets of a file got, over all its
// tests.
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
