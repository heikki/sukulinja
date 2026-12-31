// The server serves them at POST /api/<name>. They cover the parishes of the
// install, the church books of a parish and their downloads, Storage, and the
// key of the assistant, and the browser of links. Astia Images and the re-scan of a Volume have their own
// routes (/astia/volumes/…). The datasets as a whole also have their own routes
// (/datasets, /import).

import type {
  AssistantKeyStatus,
  ChurchBookArchive,
  ChurchBookVolume,
  DownloadStatus,
  LinkBrowser,
  OffloadFolder,
  SshyLoginStatus,
  StorageStatus
} from '@/shared/types';

import { answers, asksNothing, writes } from './operation';
import { isInteger, isName, isString } from './read';

const ARCHIVE_ID = /^\d+$/u;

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
  // When Astia does not give the title, the id replaces it.
  parishes: asksNothing<ChurchBookArchive[]>('the parishes'),

  // The best match is first.
  findParishArchives: answers<{ name: string }, ChurchBookArchive[]>(
    'Finding',
    '{ name }',
    ({ name }) => (isString(name) ? { name } : null)
  ),

  addParish: answers<{ archiveId: string }, undefined>(
    'Adding the parish',
    '{ archiveId }',
    archiveOf
  ),

  // The server refuses while a spelling links into it.
  removeParish: answers<{ archiveId: string }, undefined>(
    'Removing the parish',
    '{ archiveId }',
    archiveOf
  ),

  // From now on, every reference with the spelling links into the archive.
  linkSpelling: writes<{ spelling: string; archiveId: string }, undefined>(
    'Linking',
    '{ spelling, archiveId }',
    (body) => {
      const archive = archiveOf(body);
      const { spelling } = body;
      if (archive === null || !isName(spelling) || spelling.trim() === '') {
        return null;
      }
      return { ...archive, spelling };
    },
    ['person']
  ),

  churchBooks: answers<{ archiveId: string }, ChurchBookVolume[]>(
    'the church books',
    '{ archiveId }',
    archiveOf
  ),

  // The operations that start, continue or stop a download also answer with
  // this list.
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

  // The operations that set the cap to one of the choices, or clear Storage,
  // also answer with the new state.
  storage: asksNothing<StorageStatus>('Storage'),
  setStorageCap: answers<{ cap: number }, StorageStatus>(
    'Setting the cap',
    '{ cap }',
    ({ cap }) => (isInteger(cap) ? { cap } : null)
  ),
  clearStorage: asksNothing<StorageStatus>('Clearing Storage'),

  // Null means no folder, and then an offload deletes the Images. The choice
  // uses the folder picker of the app. The server refuses the choice outside
  // the app. Each operation answers with the new state.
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
  removeAssistantKey: asksNothing<AssistantKeyStatus>('Removing the key'),

  // The switch of SSHY, and the login of the person there. The login stays while
  // the switch is off. The operation that saves the login first tries it
  // at SSHY. The server never sends the password back.
  sshyLogin: asksNothing<SshyLoginStatus>('the SSHY login'),
  turnSshy: answers<{ on: boolean }, SshyLoginStatus>(
    'Turning SSHY on or off',
    '{ on }',
    ({ on }) => (typeof on === 'boolean' ? { on } : null)
  ),
  setSshyLogin: answers<{ user: string; password: string }, SshyLoginStatus>(
    'Signing in to SSHY',
    '{ user, password }',
    ({ user, password }) =>
      isName(user) && isName(password) ? { user: user.trim(), password } : null
  ),
  removeSshyLogin: asksNothing<SshyLoginStatus>('Removing the SSHY login'),

  // The browser that opens a link to the web. The app reads it at each link.
  // The operation that sets it also answers with the new value.
  linkBrowser: asksNothing<LinkBrowser>('the browser of links'),
  setLinkBrowser: answers<{ browser: LinkBrowser }, LinkBrowser>(
    'Saving the browser',
    '{ browser }',
    ({ browser }) =>
      browser === 'default' || browser === 'safari' ? { browser } : null
  )
};

export type AppOperations = typeof APP_OPERATIONS;
