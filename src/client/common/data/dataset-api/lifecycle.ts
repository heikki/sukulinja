// The calls of the chooser to the app about whole datasets: list, start,
// import, export, duplicate, rename and delete. This is the twin of the Dataset API for the verbs
// of the registry. It also has their route strings.

import { trusted } from '@/shared/trusted';
import type {
  DatasetInfo,
  ExportSaved,
  ImportEvent,
  PersonName
} from '@/shared/types';

import { ApiError, asker, NOT_RESPONDING } from './ask';
import type { FetchOptions } from './ask';
import { readNdjson } from './ndjson';

export interface ImportHooks {
  progress: (message: string) => void;
}

// Each call rejects with ApiError when it fails.
export interface LifecycleApi {
  list: () => Promise<DatasetInfo[]>;
  importFile: (
    upload: { file: File; name: string },
    hooks: ImportHooks
  ) => Promise<DatasetInfo>;
  create: (fields: PersonName & { name: string }) => Promise<DatasetInfo>;
  // Saves the GEDZIP of the dataset into Downloads.
  exportAs: (slug: string) => Promise<ExportSaved>;
  // The copy keeps every record with its id and UID.
  duplicate: (slug: string, name: string) => Promise<DatasetInfo>;
  // The slug changes with the name.
  rename: (slug: string, name: string) => Promise<DatasetInfo>;
  remove: (slug: string) => Promise<void>;
}

export function openLifecycleApi({
  fetch: send = async (req) => await fetch(req),
  origin = ''
}: FetchOptions = {}): LifecycleApi {
  const ask = asker(send);
  const datasets = `${origin}/datasets`;

  async function outcome(body: ReadableStream<Uint8Array>, on: ImportHooks) {
    try {
      for await (const raw of readNdjson(body)) {
        const event = trusted<ImportEvent>(raw);
        if (event.type === 'log') on.progress(event.message);
        else if (event.type === 'error') throw new ApiError(event.message);
        else return event.info;
      }
    } catch (err) {
      // A line that is not JSON is a bug. A cut stream is not a bug.
      if (err instanceof ApiError || err instanceof SyntaxError) throw err;
      throw new ApiError(NOT_RESPONDING, { cause: err });
    }
    throw new ApiError('The import ended without saying how.');
  }

  return {
    async list() {
      const res = await ask('Datasets', datasets);
      return trusted<DatasetInfo[]>(await res.json());
    },

    async importFile({ file, name }, hooks) {
      const body = new FormData();
      body.append('file', file);
      body.append('name', name);
      const res = await ask('Importing', `${origin}/import`, {
        method: 'POST',
        body
      });
      if (res.body === null) throw new ApiError('Importing failed (no answer)');
      return await outcome(res.body, hooks);
    },

    async create(fields) {
      const res = await ask('Creating the dataset', datasets, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(fields)
      });
      return trusted<DatasetInfo>(await res.json());
    },

    async exportAs(slug) {
      const res = await ask('Exporting', `${datasets}/${slug}/export`, {
        method: 'POST'
      });
      return trusted<ExportSaved>(await res.json());
    },

    async duplicate(slug, name) {
      const res = await ask('Duplicating', `${datasets}/${slug}/duplicate`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name })
      });
      return trusted<DatasetInfo>(await res.json());
    },

    async rename(slug, name) {
      const res = await ask('Renaming', `${datasets}/${slug}/rename`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name })
      });
      return trusted<DatasetInfo>(await res.json());
    },

    async remove(slug) {
      await ask('Deleting', `${datasets}/${slug}`, { method: 'DELETE' });
    }
  };
}
