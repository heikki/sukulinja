export interface DatasetInfo {
  slug: string;
  displayName: string;
  personCount: number;
  familyCount: number;
  importedAt: string | null;
  sourceFilename: string | null;
  // Set when the dataset does not open (ADR-0018). An older version of the app
  // built it, and the migrations do not reach that version, or a newer version
  // built it. The value is null when the dataset opens. You can only delete an
  // older dataset. A newer dataset opens again in its version.
  outdated: 'older' | 'newer' | null;
}

// The import sends one event on each line. First it tells its steps, then it
// tells whether it saved the dataset.
export type ImportEvent =
  | { type: 'log'; message: string }
  | { type: 'error'; message: string }
  | { type: 'done'; info: DatasetInfo };

export interface ExportSaved {
  path: string;
}

// What a sync from another dataset brought, or would bring (ADR-0043). The
// other dataset is the model, so this dataset becomes the same. `added` and
// `removed` name the people that came and went. `names` counts the changed
// names and sexes, and `facts` counts the Facts. `links` counts the people who
// moved to another family or left a family. `paired` counts the people with no
// shared UID that the sync took as the same person by their name, birth year
// and family. `apart` counts the people there with no connection to a person
// here, which the sync does not bring. `photos` counts the Photos and the
// changed links without a Box. `tags` counts the Tags. `notes` counts the
// notes of people, families and Facts. `citations` counts the new, changed and removed Citations, the
// changed support, and the changed sources and Entries. `skipped` tells each change that the app refused, for example a
// delete that cuts the tree.
export interface SyncReport {
  from: string;
  added: string[];
  removed: string[];
  names: number;
  facts: { added: number; changed: number; removed: number };
  photos: {
    added: number;
    removed: number;
    links: number;
    origins: number;
    titles: number;
  };
  tags: { added: number; changed: number; removed: number };
  notes: { added: number; removed: number };
  citations: {
    added: number;
    changed: number;
    removed: number;
    supports: number;
    sources: number;
    entries: number;
  };
  families: number;
  links: number;
  paired: number;
  apart: number;
  skipped: string[];
}
