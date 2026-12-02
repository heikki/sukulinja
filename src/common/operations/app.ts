// The operations outside a dataset, which all datasets share (operation.ts).
// The server serves them at POST /api/<name>. They cover the parishes of the
// install, the church books of a parish and their downloads, Storage, and the
// key of the assistant. Astia Images and the re-scan of a Volume have their own
// routes (/astia/volumes/…). The datasets as a whole also have their own routes
// (/datasets, /import).

import type {
  AssistantKeyStatus,
  ChurchBookArchive,
  ChurchBookVolume,
  DownloadStatus,
  OffloadFolder,
  StorageStatus
} from '@/common/types';

import { answers, asksNothing } from './operation';
import { isInteger, isName, isString } from './read';

const ARCHIVE_ID = /^\d+$/u;

// The id of an Astia archive or Volume: digits.
function isAstiaId(value: unknown): value is string {
  return typeof value === 'string' && ARCHIVE_ID.test(value);
}

function archiveOf(body: Record<string, unknown>) {
  const { archiveId } = body;
  return isAstiaId(archiveId) ? { archiveId } : null;
}

function volumeOf(body: Record<string, unknown>) {
  const { volumeId } = body;
  return isAstiaId(volumeId) ? { volumeId } : null;
}

export const APP_OPERATIONS = {
  // Every parish, with the Astia title of its archive. When Astia does not give
  // the title, the id replaces it.
  parishes: asksNothing<ChurchBookArchive[]>('the parishes'),

  // The parish archives with the titles that start most like `name`. The best
  // match is first.
  findParishArchives: answers<{ name: string }, ChurchBookArchive[]>(
    'Finding',
    '{ name }',
    ({ name }) => (isString(name) ? { name } : null)
  ),

  // Adds the archive to the parishes of the install, with no spelling.
  addParish: answers<{ archiveId: string }, undefined>(
    'Adding the parish',
    '{ archiveId }',
    archiveOf
  ),

  // Removes the archive from the parishes of the install. The server refuses
  // while a spelling links into it.
  removeParish: answers<{ archiveId: string }, undefined>(
    'Removing the parish',
    '{ archiveId }',
    archiveOf
  ),

  // From now on, every reference with the spelling links into the archive.
  linkSpelling: answers<{ spelling: string; archiveId: string }, undefined>(
    'Linking',
    '{ spelling, archiveId }',
    (body) => {
      const archive = archiveOf(body);
      const { spelling } = body;
      if (archive === null || !isName(spelling) || spelling.trim() === '') {
        return null;
      }
      return { ...archive, spelling };
    }
  ),

  // The Volumes of the parish archive, with the part of each Volume that is on
  // disk.
  churchBooks: answers<{ archiveId: string }, ChurchBookVolume[]>(
    'the church books',
    '{ archiveId }',
    archiveOf
  ),

  // Each download in this run. The operations that start, continue or stop a
  // download also answer with this list.
  downloads: asksNothing<DownloadStatus[]>('the downloads'),
  startDownload: answers<{ volumeId: string }, DownloadStatus[]>(
    'Downloading',
    '{ volumeId }',
    volumeOf
  ),
  stopDownload: answers<{ volumeId: string }, DownloadStatus[]>(
    'Stopping the download',
    '{ volumeId }',
    volumeOf
  ),

  // Removes a Volume from the disk and from the Offload folder, and stops its
  // download.
  removeVolume: answers<{ volumeId: string }, undefined>(
    'Removing',
    '{ volumeId }',
    volumeOf
  ),
  // Removes from the disk every Image of the Volume that no Citation of a
  // dataset links to. It also stops the download. The app gets no other Image
  // until a person brings the Volume back.
  offload: answers<{ volumeId: string }, undefined>(
    'Offloading',
    '{ volumeId }',
    volumeOf
  ),

  // True when the Volume is Offloaded. Then only its cited Images load.
  isOffloaded: answers<{ volumeId: string }, boolean>(
    'whether it is offloaded',
    '{ volumeId }',
    volumeOf
  ),
  // The bytes that an offload of the Volume would free. The offload keeps the
  // cited Images. The answer is null when the server cannot know the bytes.
  offloadFrees: answers<{ volumeId: string }, number | null>(
    'what offloading frees',
    '{ volumeId }',
    volumeOf
  ),

  // The fill of Storage and its cap. The operations that set the cap to one of
  // the choices, or clear Storage, also answer with the new state.
  storage: asksNothing<StorageStatus>('Storage'),
  setStorageCap: answers<{ cap: number }, StorageStatus>(
    'Setting the cap',
    '{ cap }',
    ({ cap }) => (isInteger(cap) ? { cap } : null)
  ),
  clearStorage: asksNothing<StorageStatus>('Clearing Storage'),

  // The Offload folder, which gets the Images of an offload, and whether it is
  // attached. Null means no folder, and then an offload deletes the Images. The
  // choice uses the folder picker of the app. The server refuses the choice
  // outside the app. Each operation answers with the new state.
  offloadFolder: asksNothing<OffloadFolder | null>('the offload folder'),
  chooseOffloadFolder: asksNothing<OffloadFolder | null>('Choosing a folder'),
  clearOffloadFolder: asksNothing<OffloadFolder | null>(
    'Clearing the offload folder'
  ),

  // The source of the credentials of the assistant. The operations that save or
  // remove a key also answer with the new state. The server never sends the key
  // back.
  assistantKey: asksNothing<AssistantKeyStatus>('the key'),
  setAssistantKey: answers<{ key: string }, AssistantKeyStatus>(
    'Saving the key',
    '{ key }',
    ({ key }) => {
      const trimmed = isString(key) ? key.trim() : '';
      return trimmed === '' ? null : { key: trimmed };
    }
  ),
  removeAssistantKey: asksNothing<AssistantKeyStatus>('Removing the key')
};

export type AppOperations = typeof APP_OPERATIONS;
