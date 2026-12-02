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
