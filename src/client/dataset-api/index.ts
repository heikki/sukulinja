// What a dataset's screens ask the app: one method per question, answered
// typed. `openDatasetApi` asks over HTTP, by the dataset's operations
// (common/operations); `memoryDatasetApi` (memory.ts) answers from values
// a test gives.

import type { ClaudeModel } from '@/common/assistant-choices';
import type {
  BoxAt,
  ConversionTarget,
  EntryAsked,
  EntryEdit,
  EntryLines,
  EntryTarget,
  InEntry,
  Operations
} from '@/common/operations';
import type { MoveTarget } from '@/common/tree-cut';
import type {
  AddedPhoto,
  Applied,
  AssistantEvent,
  AssistantQuestion,
  BookSuggestion,
  Box,
  Change,
  ChurchBookArchive,
  CitationLinks,
  CitationRow,
  DatasetInfo,
  FactFields,
  FamilyRow,
  ListedBook,
  NewFact,
  NewRelative,
  PageMark,
  PageNumbering,
  PersonDetails,
  PersonName,
  PersonRow,
  PhotoRow,
  Reminder,
  ReminderChange,
  ReminderTarget,
  Rescan,
  VisionPageTry,
  VisionSurvey,
  VolumeChoices,
  VolumeCitation,
  VolumeContents,
  VolumeLocating,
  VolumePages,
  VolumesView
} from '@/common/types';

import { asker, operationsAt, settled } from './ask';
import type { FetchOptions } from './ask';

export { ApiError, NOT_RESPONDING } from './ask';
export type { FetchOptions } from './ask';

export type {
  BoxAt,
  EntryAt,
  EntryEdit,
  EntryTarget,
  InEntry,
  ConversionTarget
} from '@/common/operations';

// Each call rejects with ApiError when it fails, and with the signal's
// reason once `signal` aborts.
export interface DatasetApi {
  persons: (signal?: AbortSignal) => Promise<PersonRow[]>;
  families: (signal?: AbortSignal) => Promise<FamilyRow[]>;
  person: (id: number, signal?: AbortSignal) => Promise<PersonDetails>;
  // A person's church-book references as each one's Links resolve.
  personLinks: (
    id: number,
    signal?: AbortSignal
  ) => AsyncGenerator<CitationLinks, void, undefined>;
  // Saves a Conversion: the reference's Links, resolved again.
  convert: (citationId: number, at: ConversionTarget) => Promise<CitationLinks>;
  // Takes back the reference's Box at `at`, a Conversion's or a Match's:
  // its Links, resolved again.
  discard: (citationId: number, at: BoxAt) => Promise<CitationLinks>;
  // Looks for the citations' references on the Image `at` in one question
  // to the vision model, saving the Matches it confirms (ADR-0029).
  findAllOnImage: (
    citationIds: number[],
    at: BoxAt,
    model: ClaudeModel
  ) => Promise<VisionPageTry>;
  // Reads how the Volume numbers its pages and saves it as Page pins
  // (ADR-0032); `fresh`, reading it all again.
  surveyPages: (
    volumeId: string,
    volume: string,
    model: ClaudeModel,
    fresh: boolean
  ) => Promise<VisionSurvey>;
  // Locates every estimate in the Volume, `volume` by its label: its page
  // survey first where none of its pages are known, then each Image's
  // estimates (ADR-0032), a line a step.
  locateVolume: (
    volumeId: string,
    volume: string,
    model: ClaudeModel
  ) => AsyncGenerator<VolumeLocating, void, undefined>;
  // Makes an Entry with a Citation of it for each person named (ADR-0026):
  // them as the Volume's citations list them, in the order named.
  citeEntry: (at: EntryTarget, people: InEntry[]) => Promise<VolumeCitation[]>;
  // What an Entry would do to the tree as it is now, as its card lists it
  // (ADR-0033).
  entryOffers: (asked: EntryAsked, signal?: AbortSignal) => Promise<EntryLines>;
  // Changes an Entry as a whole, or refuses all of it (ADR-0026): its
  // Citations as the Volume's citations list them.
  editEntry: (entryId: number, edit: EntryEdit) => Promise<VolumeCitation[]>;
  // Puts what a Citation says: its Entry's, for everyone citing it, else
  // its own.
  retext: (citationId: number, text: string | null) => Promise<void>;
  // Deletes an Entry with all its Citations.
  deleteEntry: (entryId: number) => Promise<void>;
  // Deletes a Citation made in the app.
  uncite: (citationId: number) => Promise<void>;
  // Makes a Citation support one of its person's Facts, or no longer
  // (`on` false): the Citation as it then is.
  support: (
    citationId: number,
    factId: number,
    on: boolean
  ) => Promise<CitationRow>;
  // The Volumes a reference can be put in.
  volumeChoices: (
    citationId: number,
    signal?: AbortSignal
  ) => Promise<VolumeChoices>;
  // The dataset's people citing a Volume, wherever its Links put them.
  volumeCitations: (
    volumeId: string,
    signal?: AbortSignal
  ) => Promise<VolumeCitation[]>;
  // The pages the Volume's Page pins put on each of its Images, and
  // what's known of its numbering. Page pins are the install's, for every
  // dataset.
  volumePages: (
    at: { volumeId: string; volume: string },
    signal?: AbortSignal
  ) => Promise<VolumePages>;
  // Sets the Image's pages by hand, a spread's two or one, or with null
  // takes them away: the Volume's pages then.
  setImagePage: (
    at: { volumeId: string; volume: string; image: number },
    pages: number[] | null
  ) => Promise<VolumePages>;
  // Takes every Page pin of the Volume away: its pages then.
  clearVolumePages: (at: {
    volumeId: string;
    volume: string;
  }) => Promise<VolumePages>;
  // Marks the Volume's page numbers checked, or as none, locking them, or
  // with null no longer: what's then known of them.
  markPages: (
    at: { volumeId: string; volume: string },
    as: PageMark | null
  ) => Promise<PageNumbering>;
  // The archives the dataset's church books are in, most cited first.
  archives: (signal?: AbortSignal) => Promise<ChurchBookArchive[]>;
  // How many of the dataset's Citations link into each of a parish
  // archive's Volumes, by Volume id; one with none is left out.
  archiveCitations: (
    archiveId: string,
    signal?: AbortSignal
  ) => Promise<Record<string, number>>;
  // The dataset's Book list: the Volumes its Citations link into and
  // those added by hand, by archive.
  bookList: (signal?: AbortSignal) => Promise<ListedBook[]>;
  // Adds the archive's Volume to the Book list, or takes one added off:
  // the list. A refusal says why in the app's words.
  listBook: (at: {
    volumeId: string;
    archiveId: string;
  }) => Promise<ListedBook[]>;
  unlistBook: (volumeId: string) => Promise<ListedBook[]>;
  // The Volumes view: the Book list's Volumes, then every other one on
  // this computer, each with its page numbers and its buttons' steps; and
  // Storage's fill.
  volumesView: (signal?: AbortSignal) => Promise<VolumesView>;
  // The person's Expected entries in the order of their life, each with
  // the Volumes it fits.
  personBooks: (
    personId: number,
    signal?: AbortSignal
  ) => Promise<BookSuggestion[]>;
  // What Astia says of a Volume, in one answer: its Images and its
  // archive.
  volume: (volumeId: string, signal?: AbortSignal) => Promise<VolumeContents>;
  // Astia's re-scan of the Volume not yet switched to, and what switching
  // leaves out; null when there's none.
  volumeRescan: (
    volumeId: string,
    signal?: AbortSignal
  ) => Promise<Rescan | null>;
  // Switches the Volume, `volume` by its label, to Astia's new filming:
  // its Images' viewer URLs.
  switchFilming: (volumeId: string, volume: string) => Promise<string[]>;
  // An Image as the app serves and caches it; `retry` makes a failed load
  // ask again.
  imageUrl: (volumeId: string, n: number, retry: number) => string;
  // Astia's 250px thumbnail of an Image.
  thumbUrl: (volumeId: string, n: number) => string;
  // Every Photo of the dataset, those no one is linked to or tagged in
  // first, then as the import listed them.
  photos: (signal?: AbortSignal) => Promise<PhotoRow[]>;
  // A Photo's file, as the dataset stores it.
  mediaUrl: (storedPath: string) => string;
  // A Photo's thumbnail, for a tile: a few hundred pixels across.
  photoThumbUrl: (storedPath: string) => string;
  // Adds a picture from disk as a Photo linked to no one: it, or the one
  // the dataset has of the same file. Refused for what isn't a picture.
  addPhoto: (file: File) => Promise<AddedPhoto>;
  // Deletes a Photo, its links and its file.
  deletePhoto: (photoId: number) => Promise<void>;
  // Tags the person in the Photo at `box`, or moves their Tag there; the
  // Photo as it is now.
  tag: (photoId: number, personId: number, box: Box) => Promise<PhotoRow>;
  // Takes back the person's Tag in the Photo; the Photo as it is now.
  untag: (photoId: number, personId: number) => Promise<PhotoRow>;
  // Makes the Photo the person's portrait, cropped to their Tag's Box; the
  // Photo as it is now.
  choosePortrait: (photoId: number, personId: number) => Promise<PhotoRow>;
  // Every Change made to the dataset, newest first.
  changes: (signal?: AbortSignal) => Promise<Change[]>;
  // Forgets every Change.
  clearChanges: () => Promise<void>;
  // Every Reminder, newest first, open or done.
  reminders: (signal?: AbortSignal) => Promise<Reminder[]>;
  // Writes a Reminder on the target, or with null, on nothing: it as
  // stored.
  remind: (text: string, on: ReminderTarget | null) => Promise<Reminder>;
  // Changes a Reminder's text, or marks it done or open again: it as
  // stored.
  changeReminder: (id: number, change: ReminderChange) => Promise<Reminder>;
  deleteReminder: (id: number) => Promise<void>;
  // The places the dataset's Facts name, the most named first.
  places: (signal?: AbortSignal) => Promise<string[]>;
  // Adds a Fact to the person, or to one of their families: its id.
  addFact: (personId: number, fact: NewFact) => Promise<number>;
  // Adds a new person to the tree as the person's relative: their id.
  addRelative: (personId: number, relative: NewRelative) => Promise<number>;
  // Changes the person's name and sex.
  editPerson: (personId: number, name: PersonName) => Promise<void>;
  // Takes the person out of the family, as a child or a parent.
  unlink: (personId: number, familyId: number) => Promise<void>;
  // Moves the person from the family to another, as a child or a parent.
  move: (personId: number, from: number, to: MoveTarget) => Promise<void>;
  // Deletes the person, with all they held.
  deletePerson: (personId: number) => Promise<void>;
  // Copies the people, with all they hold, as a new dataset under the
  // name: the new dataset as listed.
  copyToNewDataset: (name: string, personIds: number[]) => Promise<DatasetInfo>;
  // Changes what one of the person's Facts, or their families', says.
  editFact: (
    personId: number,
    factId: number,
    fields: FactFields
  ) => Promise<void>;
  // Deletes one, its Citations moving to its person or family.
  deleteFact: (personId: number, factId: number) => Promise<void>;
  // Asks the assistant: what it tells of the turn as it runs, the
  // conversation's id first.
  ask: (
    question: AssistantQuestion,
    signal?: AbortSignal
  ) => AsyncGenerator<AssistantEvent, void, undefined>;
  // Applies the ticked items of the conversation's Proposal, by id, through
  // the app's own operations: what each did.
  applyProposal: (conversation: string, items: number[]) => Promise<Applied>;
  // Forgets a conversation with the assistant.
  forgetConversation: (id: string) => Promise<void>;
}

// How many times each Volume was switched to a re-scan while the app is
// open, for every dataset: an Image's URL carries it, as the webview keeps
// what it showed by URL alone, and a re-scan puts another photograph at
// the same number.
const switches = new Map<string, number>();

// The dataset `slug`, over HTTP.
export function openDatasetApi(
  slug: string,
  {
    fetch: send = async (req) => await fetch(req),
    origin = ''
  }: FetchOptions = {}
): DatasetApi {
  const dataset = `${origin}/d/${slug}`;
  const astia = `${origin}/astia/volumes`;

  // The Volume's Image by number, as the filming it's on now has it.
  function imageAt(volumeId: string, n: number, query: Record<string, string>) {
    const filming = switches.get(volumeId);
    const params = new URLSearchParams({
      ...query,
      ...(filming === undefined ? {} : { filming: `${filming}` })
    }).toString();
    const url = `${astia}/${volumeId}/images/${n}`;
    return params === '' ? url : `${url}?${params}`;
  }

  const ask = asker(send);
  const { call, lines } = operationsAt<Operations>(send, `${dataset}/api`);

  return {
    persons: async (signal) => await call('persons', {}, 'persons', signal),
    families: async (signal) => await call('families', {}, 'families', signal),
    person: async (personId, signal) =>
      await call('person', { personId }, 'person', signal),
    personLinks: (personId, signal) =>
      lines('personLinks', { personId }, 'Links', signal),
    convert: async (citationId, at) =>
      await call('convert', { citationId, at }, 'Placing the entry'),
    discard: async (citationId, at) =>
      await call('discard', { citationId, at }, 'Discard'),
    findAllOnImage: async (citationIds, at, model) =>
      await call('findAllOnImage', { citationIds, at, model }, 'Vision Match'),
    surveyPages: async (volumeId, volume, model, fresh) =>
      await call(
        'surveyPages',
        { volumeId, volume, model, fresh },
        'Page survey'
      ),
    locateVolume: (volumeId, volume, model) =>
      lines('locateVolume', { volumeId, volume, model }, 'Vision Match'),
    citeEntry: async (at, people) =>
      await call('citeEntry', { at, people }, 'Citing'),
    entryOffers: async (asked, signal) =>
      await call('entryOffers', asked, 'the lines', signal),
    editEntry: async (entryId, edit) =>
      await call('editEntry', { entryId, edit }, 'Saving'),
    async retext(citationId, text) {
      await call('retext', { citationId, text }, 'Saving');
    },
    async deleteEntry(entryId) {
      await call('deleteEntry', { entryId }, 'Deleting');
    },
    async uncite(citationId) {
      await call('uncite', { citationId }, 'Deleting');
    },
    support: async (citationId, factId, on) =>
      await call('support', { citationId, factId, on }, 'Saving'),
    volumeChoices: async (citationId, signal) =>
      await call('volumeChoices', { citationId }, 'the Volumes', signal),
    volumeCitations: async (volumeId, signal) =>
      await call(
        'volumeCitations',
        { volumeId },
        "the Volume's citations",
        signal
      ),
    volumePages: async (at, signal) =>
      await call('volumePages', at, "the Volume's pages", signal),
    setImagePage: async (at, pages) =>
      await call('setImagePage', { ...at, pages }, 'the page'),
    clearVolumePages: async (at) =>
      await call('clearVolumePages', at, "the Volume's pages"),
    markPages: async (at, as) =>
      await call('markPages', { ...at, as }, 'Marking the pages'),
    archives: async (signal) =>
      await call('archives', {}, 'the church books', signal),
    archiveCitations: async (archiveId, signal) =>
      await call(
        'archiveCitations',
        { archiveId },
        "the parish's citations",
        signal
      ),
    bookList: async (signal) =>
      await call('bookList', {}, 'the church books', signal),
    volumesView: async (signal) =>
      await call('volumesView', {}, 'the volumes', signal),
    listBook: async (at) => await call('listBook', at, 'the book'),
    unlistBook: async (volumeId) =>
      await call('unlistBook', { volumeId }, 'the book'),
    personBooks: async (personId, signal) =>
      await call('personBooks', { personId }, 'the church books', signal),
    volume: async (volumeId, signal) =>
      await call('volume', { volumeId }, 'the Volume', signal),

    // Astia's, not the dataset's: shared by every dataset.
    async volumeRescan(volumeId, signal) {
      return await settled(signal, async () => {
        const url = `${astia}/${volumeId}/rescan`;
        const res = await ask("the Volume's re-scan", url, { signal });
        return ((await res.json()) as { rescan: Rescan | null }).rescan;
      });
    },

    async switchFilming(volumeId, volume) {
      const urls = await call(
        'switchFilming',
        { volumeId, volume },
        'Switching'
      );
      switches.set(volumeId, (switches.get(volumeId) ?? 0) + 1);
      return urls;
    },

    imageUrl(volumeId, n, retry) {
      return imageAt(volumeId, n, retry === 0 ? {} : { retry: `${retry}` });
    },

    thumbUrl: (volumeId, n) => imageAt(volumeId, n, { size: 'thumb' }),

    photos: async (signal) => await call('photos', {}, 'Photos', signal),

    mediaUrl: (storedPath) => `${dataset}/media/${storedPath}`,

    photoThumbUrl: (storedPath) => `${dataset}/thumbs/${storedPath}`,

    // The file goes as a form, not as an operation's JSON.
    async addPhoto(file) {
      const body = new FormData();
      body.append('file', file);
      const res = await ask(`Adding ${file.name}`, `${dataset}/api/addPhoto`, {
        method: 'POST',
        body
      });
      return (await res.json()) as AddedPhoto;
    },

    async deletePhoto(photoId) {
      await call('deletePhoto', { photoId }, 'Deleting the photo');
    },
    tag: async (photoId, personId, box) =>
      await call('tag', { photoId, personId, box }, 'Saving the Tag'),
    untag: async (photoId, personId) =>
      await call('untag', { photoId, personId }, 'Taking back the Tag'),
    choosePortrait: async (photoId, personId) =>
      await call(
        'choosePortrait',
        { photoId, personId },
        'Choosing the portrait'
      ),
    changes: async (signal) => await call('changes', {}, 'Changes', signal),
    async clearChanges() {
      await call('clearChanges', {}, 'Clearing the Changes');
    },
    reminders: async (signal) =>
      await call('reminders', {}, 'Reminders', signal),
    remind: async (text, on) =>
      await call('remind', { text, on }, 'Saving the Reminder'),
    changeReminder: async (id, change) =>
      await call('changeReminder', { id, change }, 'Saving the Reminder'),
    async deleteReminder(id) {
      await call('deleteReminder', { id }, 'Deleting the Reminder');
    },
    places: async (signal) => await call('places', {}, 'Places', signal),
    async editPerson(personId, name) {
      await call('editPerson', { personId, name }, 'Changing the name');
    },
    async unlink(personId, familyId) {
      await call('unlink', { personId, familyId }, 'Removing from the family');
    },
    async move(personId, from, to) {
      await call('move', { personId, from, to }, 'Moving the person');
    },
    async deletePerson(personId) {
      await call('deletePerson', { personId }, 'Deleting the person');
    },
    copyToNewDataset: async (name, personIds) =>
      await call(
        'copyToNewDataset',
        { name, personIds },
        'Making the new dataset'
      ),
    addRelative: async (personId, relative) =>
      await call('addRelative', { personId, relative }, 'Adding the person'),
    addFact: async (personId, fact) =>
      await call('addFact', { personId, fact }, 'Adding the event'),
    async editFact(personId, factId, fields) {
      await call('editFact', { personId, factId, fields }, 'Saving the event');
    },
    async deleteFact(personId, factId) {
      await call('deleteFact', { personId, factId }, 'Deleting the event');
    },
    ask: (question, signal) =>
      lines('ask', question, 'Asking the assistant', signal),
    applyProposal: async (conversation, items) =>
      await call(
        'applyProposal',
        { conversation, items },
        'Applying the Proposal'
      ),
    async forgetConversation(id) {
      await call('forgetConversation', { id }, 'Starting a new conversation');
    }
  };
}
