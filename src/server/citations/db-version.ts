import type { Database } from 'bun:sqlite';

// The version of the dataset. It changes with every write to the dataset, from
// this connection or from another.
export function datasetVersion(db: Database) {
  const { changes } = db
    .query<{ changes: number }, []>('SELECT total_changes() AS changes')
    .get()!;
  const { data_version: other } = db
    .query<{ data_version: number }, []>('PRAGMA data_version')
    .get()!;
  return `${other}.${changes}`;
}
