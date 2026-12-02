import type { AssistantChoice } from './assistant-choices';
import type { EntryEvent, EntryFields } from './entry-events';
import type { PageNumbering } from './page-numbering/types';

// A face rectangle in the source photo, in pixels of the original image. The
// avatar shows only this area, not the whole image.
export interface PhotoCrop {
  top: number;
  left: number;
  width: number;
  height: number;
}

// The rows the `persons` and `families` operations answer.
export interface PersonRow {
  id: number;
  given: string | null;
  surname: string | null;
  sex: string | null;
  birth_year: number | null;
  death_year: number | null;
  // The BIRT and DEAT dates as the file records them, for example "BET 1867 AND
  // 1879".
  birth_date: string | null;
  death_date: string | null;
  // True when the file records a death, burial or cremation, with or without a
  // date ("DEAT Y").
  died: boolean;
  photo_path: string | null;
  crop: PhotoCrop | null;
}

export interface FamilyRow {
  id: number;
  husband_id: number | null;
  wife_id: number | null;
  child_ids: number[];
}

// The registry lists a dataset with these values.
export interface DatasetInfo {
  slug: string;
  displayName: string;
  personCount: number;
  familyCount: number;
  importedAt: string | null;
  // The name of the file of the last import.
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

// The `person` operation answers with these details. The person panel shows
// them.
export interface PersonDetails {
  id: number;
  name: string | null;
  sex: string | null;
  facts: FactRow[];
  // The families in which the person is a spouse, with the name of the spouse.
  // The Facts of a marriage go to these families.
  marriages: Marriage[];
  citations: CitationRow[];
  photos: PhotoRow[];
}

export interface Marriage {
  familyId: number;
  spouse: string | null;
}

// A Photo of the person: one picture in the dataset, with its stored path.
// `people` lists the people that the Photo links to, in the order of linking.
// The Box of a person is the location that the Tag of the person gives on the
// Photo (ADR-0020). The Box is null when the link has no Tag.
export interface PhotoRow {
  id: number;
  path: string;
  people: PhotoPerson[];
}

export interface PhotoPerson {
  personId: number;
  box: Box | null;
}

// A picture added from disk. `already` is true when the dataset had the same
// file before.
export interface AddedPhoto {
  photo: PhotoRow;
  already: boolean;
}

// A fact of the person, or a fact of a marriage of the person. A marriage fact
// also gives the spouse.
export interface FactRow {
  id: number;
  // The family of a marriage fact. The value is null for a fact of the person.
  familyId: number | null;
  tag: string;
  // The kind of an EVEN or a FACT, in words ("Muutto").
  type: string | null;
  // A GEDCOM date, as the dataset stores it.
  date: string | null;
  place: string | null;
  // The GEDCOM ADDR: a mailing address (ADR-0023).
  address: string | null;
  value: string | null;
  spouse: string | null;
}

// The values of a Fact, as the person types them in the panel. The date has the
// Finnish form (typedDate). `value` is the value of an attribute, and `type` is
// the type of an Event. An empty string means no value.
export interface FactFields {
  date: string;
  place: string;
  // A mailing address (the GEDCOM ADDR, ADR-0023).
  address: string;
  value: string;
  type: string;
}

// A Fact to add to a person, of a kind that the app offers (ADDABLE_FACTS). A
// family fact, such as a marriage fact, goes to one of the families of the
// person.
export interface NewFact extends FactFields {
  tag: string;
  familyId: number | null;
}

// The relation of a new person to the person that gets the new relative.
export type Relation = 'father' | 'mother' | 'spouse' | 'child' | 'sibling';

// The sex of a person, as GEDCOM 7 gives it: male, female, other, unknown.
export type Sex = 'M' | 'F' | 'X' | 'U';

// The person to put in place as a relative. This is a new person with a name
// and a sex, or a person that is already in the tree.
export type RelativeWho = PersonName | { personId: number };

// The given names, the surname and the sex of a person, as typed. An empty
// string means no name.
export interface PersonName {
  given: string;
  surname: string;
  sex: Sex;
}

// A relative to put in place for a person. A child goes into the family
// `familyId`. This is one of the families where the person is a spouse, when
// the person has more than one. Otherwise the value is null. The value 'new'
// makes a new family with only the person.
export interface NewRelative {
  relation: Relation;
  who: RelativeWho;
  familyId: number | null | 'new';
}

export interface CitationRow {
  id: number;
  // The title of the cited source record, for example a MyHeritage collection.
  source: string | null;
  // A short form of a Church-book reference. It names the source better than
  // the collection does: "Haukivuori · Pää- ja rippikirjat 1821–1837 · p. 2".
  reference: string | null;
  // The location in the Volume that a Church-book reference points to. This is
  // the page, "p. 135", or else the date of the entry, "3.3.1761". A Citation
  // of an Astia Image gives the Image, "Image 13".
  entry: string | null;
  // The same as `entry`, but from the reference, also after a Conversion
  // (ADR-0016). The value is null for a Citation made on an Image or on another
  // source.
  referenceEntry: string | null;
  // The PAGE value, as the file records it.
  page: string | null;
  // The fields of a MyHeritage record citation. The value is null for other
  // Citations, which show `text` as recorded.
  record: RecordView | null;
  text: string | null;
  // True when the Citation cites a Finnish church book. Only such a Citation
  // can get a Link.
  churchBook: boolean;
  // Citations with the same recordKey are the Citations of one record. They
  // share one Conversion and its Box. A Citation with no Church-book reference
  // has its own recordKey.
  recordKey: string;
  // The cited church-book page. A Conversion places this page.
  citedPage: number | null;
  // The Book that a Church-book reference cites, as far as the app can read it.
  // The value is null for other sources.
  cited: CitedBook | null;
  // The ids of the Facts that the Citation supports (ADR-0022). These are Facts
  // of its person and of the marriages of that person.
  supports: number[];
  // The Entry that the Citation cites (ADR-0026). Everyone in the entry cites
  // this Entry. The value is null when the Citation cites no Entry.
  entryId: number | null;
  // The Event that the Entry records (ADR-0033). The value is null when the
  // Event is not known, or when there is no Entry.
  event: EntryEvent | null;
  // The dates and the place that the Entry gives (ADR-0033). The value is null
  // when there is no Entry.
  fields: EntryFields | null;
  // The Role of the person in the Entry. This is one of the Roles of its Event.
  // The value is null for no Role, or when there is no Entry.
  role: string | null;
}

// The parish, the kind of Book and the years that a Church-book reference
// cites.
export interface CitedBook {
  parish: string | null;
  kind: BookKind | null;
  years: Years | null;
}

export interface RecordView {
  // The person or the couple of the record.
  name: string;
  fields: RecordField[];
  household: HouseholdMember[];
}

export interface RecordField {
  label: string;
  value: string;
}

export interface HouseholdMember {
  relation: string | null;
  name: string;
  born: string | null;
}

// The source of the location of a Link. A person sets it with a Conversion
// ('hand'). The vision model suggests it ('match'). Or a count estimates it
// ('estimated').
export type Certainty = 'hand' | 'match' | 'estimated';

// The basis of an estimate: the Page pins of the Volume, or the usual numbering
// of the Book.
export type EstimateBasis = 'pins' | 'numbering';

// The source of a pin: a person saved it by hand, or the vision model saved it.
export type Provenance = 'hand' | 'vision';

// The location of an entry on an Image, in whole pixels of the full-size Image.
// GEDCOM CROP holds it in this form (ADR-0013). The Scan viewer scales it with
// the open Image. A vision reading gives fractions, and the app scales them in
// the same way.
export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

// The location in Astia that a Church-book reference points to, and the source
// of that location. A Link has a Box only when it points at the entry. A Link
// to the Volume only has no Image, and its `url` opens the first Image of the
// Volume. A Split reference has one Link for each candidate Volume.
export type Link = {
  volumeId: string;
  volume: string;
  url: string;
  // The title in Astia of the archive that holds the Volume: "Pieksämäen
  // seurakunnan arkisto". It is unset when Astia does not give it.
  archive?: string;
} & LinkTarget;

// The precision of a Link and the source of its location. The union lists only
// the pairs that occur.
export type LinkTarget =
  | {
      precision: 'entry';
      image: number;
      box: Box;
      certainty: 'hand' | 'match';
    }
  | {
      precision: 'image';
      image: number;
      certainty: 'hand' | 'estimated';
      // The basis of an estimate. Only an estimate sets it.
      from?: EstimateBasis;
    }
  | { precision: 'volume'; certainty: 'hand' | 'estimated' };

// The reason why a Church-book reference has no Link. Most reasons are facts
// about the books. Only `astia-error` can go away.
export type Unlinked =
  // The app cannot read the reference as a parish, a book and years.
  | 'unparsed'
  // The app does not know the archive of the parish in Astia.
  | 'no-archive'
  // No Volume fits the years.
  | 'no-volume'
  | 'not-digitized'
  | 'no-images'
  // A request to Astia failed.
  | 'astia-error';

// No Link, and the reason. `archive` names the archive of the parish, as in a
// Link, when the app looked through the books of the parish. Then you can
// browse its Volumes for the entry.
export interface UnlinkedResolution {
  unlinked: Unlinked;
  archive?: string;
}

export type LinkResolution = { links: Link[] } | UnlinkedResolution;

// One line of the `personLinks` operation. The server streams one line when
// each Citation resolves.
export type CitationLinks = { citationId: number } & LinkResolution;

export type {
  VisionPageTry,
  VisionSurvey,
  VisionTook,
  VisionTry,
  VolumeLocating
} from './vision';

// The kind of church book: rippikirja (communion book), lastenkirja (children's
// book), baptisms, marriages or burials.
export type BookKind = 'rippi' | 'lasten' | 'kastetut' | 'vihityt' | 'haudatut';

export interface Years {
  from: number;
  to: number;
}

// The part of a life that an Expected entry records: the baptism, the childhood
// in the lastenkirjat, the life in the rippikirjat, a marriage or the burial.
export type LifeStage = 'birth' | 'childhood' | 'life' | 'marriage' | 'death';

// An Entry that a kind of Book should hold, as the Facts of a person tell. The
// Entry is in some years, in the parishes that the places of the Facts name.
export interface ExpectedEntry {
  kind: BookKind;
  of: LifeStage;
  years: Years;
  // True when a Fact does not give all the years. For example, a life with no
  // death runs to the last year that a Fact gives.
  estimated: boolean;
  // The places of the source Facts, as written. The place of its own Fact is
  // first.
  places: string[];
}

// A parish where the app looks for an Expected entry. `parish` is the name in
// the first spelling of the parishes ("Pieksämäki"). If there is no such name,
// it is the title of the archive.
export interface LookedParish extends ChurchBookArchive {
  parish: string;
}

// A Volume that can hold an Expected entry, with its archive and the name of
// its parish.
export interface SuggestedVolume {
  id: string;
  label: string;
  years: Years | null;
  archiveId: string;
  archive: string;
  parish: string;
  // True when the places of its own Facts name the parish. False when another
  // place or source of the person names it.
  near: boolean;
}

// One row of the `personBooks` operation: an Expected entry of a person, the
// parishes of the search, and the Volumes that fit. The nearest Volumes come
// first, then the others by years. `volumes` is empty when no Volume covers the
// years, or when the app knows no parish for the places.
export interface BookSuggestion {
  expected: ExpectedEntry;
  parishes: LookedParish[];
  volumes: SuggestedVolume[];
}

// A Volume that can hold a Church-book reference, with its Astia label.
export interface VolumeChoice {
  id: string;
  label: string;
  years: Years | null;
}

export type {
  ImagePages,
  PageMark,
  PageNumbering,
  VolumePages
} from './page-numbering/types';

// The answer of the `volumeChoices` operation: the Volumes of the parish, of
// the Book that a reference cites. `fits` holds the Volumes that the years or
// the Record range give. `others` holds the rest, by years.
export interface VolumeChoices {
  fits: VolumeChoice[];
  others: VolumeChoice[];
}

// The answer of the `volume` operation: the data from Astia about a Volume.
// This data does not change while the app runs. `images` has the viewer URL of
// each Image, in order. `archive` is the title of the archive of the dataset
// that holds the Volume. It is null when no archive holds it, or when Astia
// does not give it. The people that cite the Volume can change, so the
// `volumeCitations` operation gives them.
export interface VolumeContents {
  images: string[];
  archive: string | null;
}

// One row of the `volumeCitations` operation: a church-book Citation of one
// person that resolves into the Volume.
export interface VolumeCitation {
  personId: number;
  citation: CitationRow;
  // The Link of the Citation into this Volume, as the person panel resolves it.
  link: Link;
}

// The answer of the `storage` operation, in bytes. `cap` is the maximum space
// for Astia Images, and `used` is the space that they use now. `kept` is the
// part of `used` that Offloaded Volumes keep. A clear does not remove it, and
// the cap does not remove it. `caps` lists the caps that you can choose.
export interface StorageStatus {
  cap: number;
  used: number;
  kept: number;
  caps: number[];
}

// The part of a Volume that Storage has on disk. `images` is the number of
// full-size Images in the Astia list. It is null until the app gets the list.
// `bytes` is the space of the files.
export interface VolumeOnDisk {
  images: number | null;
  cached: number;
  bytes: number;
}

// The download of a Volume in this run: in the queue, in progress, or stopped.
// A person can stop it, or an error can stop it. The errors are: the app cannot
// reach Astia, Astia gives no image for a file that it lists, or Astia scanned
// the Volume again. The list does not show a finished download. The disk tells
// the result.
export type DownloadState = 'queued' | 'downloading' | 'stopped';
export type DownloadError = 'unreachable' | 'no-image' | 'rescanned';

// One row of the `downloads` operation: one download in this run.
export interface DownloadStatus {
  volumeId: string;
  state: DownloadState;
  error: DownloadError | null;
}

// One row of the `archives` operation: an archive that holds church books of
// the dataset. `title` is the title in Astia ("Juvan seurakunnan arkisto"), the
// same as `archive` in a Link. When Astia does not give the title, `title` is
// the id.
export interface ChurchBookArchive {
  archiveId: string;
  title: string;
}

// One row of the `churchBooks` operation: a Volume of the parish, in the Astia
// order. The row tells what is on disk and gives the download, if there is one.
export interface ChurchBookVolume {
  id: string;
  label: string;
  // The kind of Book and the years that the label gives. Each is null when the
  // label does not give it.
  kind: BookKind | null;
  years: Years | null;
  digitized: boolean;
  onDisk: VolumeOnDisk;
  download: DownloadStatus | null;
  // The full-size Images and bytes that an Offloaded Volume moved away. An
  // Offloaded Volume keeps only its cited Images and gets no other Images. The
  // value is null for other Volumes.
  offloaded: { images: number; bytes: number } | null;
  next: StorageSteps;
}

// The next step of Storage for a Volume, as the buttons of its row offer it.
// `move` starts the download, brings the Images back from the Offload folder
// and downloads the rest, stops the download, or offloads. `trash` removes all
// Images from disk and from the Offload folder. Null means no step, for example
// when the Offload folder is away.
export interface StorageSteps {
  move: 'start' | 'bringBack' | 'stop' | 'offload' | null;
  trash: 'remove' | null;
}

// One row of the `bookList` operation: a Volume on the Book list of the
// dataset. The row gives the id and the title of its archive. `cited` is the
// number of Citations of the dataset that link into it. `added` is true when a
// person added it to the list by hand. A Volume with no linked Citations is on
// the list only when a person added it. A person can remove it.
export interface ListedBook extends ChurchBookVolume {
  archiveId: string;
  archive: string;
  cited: number;
  added: boolean;
}

// One row of the Volumes view. The Volume is on the Book list of the dataset.
// Or it is on the list of another dataset, or this computer has files of it
// (`onList` false).
//
// `archiveId` and `archive` give the archive. They are null when the Volume is
// in no parish of the install. `cited` counts the Citations of this dataset
// that link into the Volume. `citedAll` counts them in all datasets. `added` is
// true when a person added the Volume by hand.
//
// `steps.move` is the download step of Storage. `steps.trash` is the step of
// Storage, or 'unlist'. 'unlist' removes a Volume from the list when a person
// added it, no Citation cites it, and no file of it is here.
export interface VolumesRow extends Omit<ChurchBookVolume, 'next'> {
  archiveId: string | null;
  archive: string | null;
  onList: boolean;
  cited: number;
  citedAll: number;
  added: boolean;
  pages: PageNumbering;
  steps: {
    move: StorageSteps['move'];
    trash: StorageSteps['trash'] | 'unlist';
  };
}

// The answer of the `volumesView` operation. `rows` gives the Book list first,
// by archive. Then it gives the Volumes of the other datasets and the other
// Volumes on this computer. `listed` is false when the app cannot make the Book
// list, for example when it cannot reach Astia. `storage` tells how full
// Storage is.
export interface VolumesView {
  rows: VolumesRow[];
  listed: boolean;
  storage: StorageStatus;
}

// The Offload folder of the install, and whether its drive is attached.
export interface OffloadFolder {
  path: string;
  attached: boolean;
}

// A pin on an old filming of its Volume, after Astia replaced the filming. A
// switch to the new filming leaves this pin out. The data folder or the
// Conversions of a dataset hold the pin, on its Image. A Page pin gives its
// pages. A Record pin gives its record. A Reference pin gives the URL of its
// reference.
export interface StalePin {
  kind: 'page' | 'record' | 'reference';
  by: Provenance;
  image: number;
  pages?: number[];
  record?: number;
  url?: string;
  // Only for a Record pin or a Reference pin: the recordKey of the pinned
  // Citations.
  recordKey?: string;
}

// The answer of GET /astia/volumes/:id/rescan: a new Astia scan of the Volume
// that the app has not switched to. `cached` is the Image count of the shown
// filming. `images` is the Image count of the new filming. The endpoint answers
// null when the list of the Volume is the same as the cache.
export interface Rescan {
  cached: number;
  images: number;
  stale: StalePin[];
}

// The target of an item that the app keeps beside the tree, such as a Reminder.
// The target is a person, a Citation of a person, or an Image of a Volume. A
// Citation has its source and its reference. An Image has the file that it had
// when the item was made. `stale` is true when the filming of the Volume
// changed after that.
export type On =
  | { kind: 'person'; personId: number }
  | {
      kind: 'citation';
      personId: number;
      citationId: number;
      source: string | null;
      reference: string | null;
    }
  | {
      kind: 'image';
      volumeId: string;
      volume: string;
      image: number;
      fileId: string;
      stale: boolean;
      // The person that was selected when the item was written, or null.
      personId: number | null;
    };

// A note to come back to, written in the app. `on` is its target, or null for
// no target. `done` is the time when a person marked it done. It is null while
// the Reminder is open. Both times are ISO 8601.
export interface Reminder {
  id: number;
  text: string;
  on: ReminderOn | null;
  created: string;
  done: string | null;
}

// The target of a Reminder: a person, or an Image. An Image can also have a
// person.
export type ReminderOn = Exclude<On, { kind: 'citation' }>;

// The target of a new Reminder. Null gives it no target.
export type ReminderTarget = Exclude<OnTarget, { citationId: number }>;

// The target of a new item.
export type OnTarget =
  | { personId: number }
  | { citationId: number }
  | {
      volumeId: string;
      volume: string;
      image: number;
      fileId: string;
      personId?: number;
    };

// The action of a Change, as the app recorded it at that time.
//
// - 'convert': a Conversion at the entry. Changes from before ADR-0040 can be
//   at the Image or only at the Volume. `confirmed` is true when the Conversion
//   confirmed a Match. `moved` is true when a Citation of an Image moved to
//   another entry. Newer Changes record that as 'move'. `pagePin` is the cited
//   page that it pinned.
// - 'discard': a Discard.
// - 'cite' and 'uncite': a Citation made in the Scan viewer, or deleted.
//   'uncite' gives what the Citation cited.
// - 'import': the import that made the dataset.
// - 'switch-filming': a Volume switched to the new Astia filming. It gives the
//   Image counts and the number of pins that it left out.
export type ChangeWhat =
  | {
      kind: 'convert';
      at: 'entry' | 'image' | 'volume';
      volume: string;
      image: number | null;
      confirmed: boolean;
      moved: boolean;
      citations: number;
      pagePin: number | null;
    }
  | { kind: 'discard'; volume: string; image: number }
  | { kind: 'cite'; volume: string; image: number }
  | { kind: 'uncite'; cited: string | null }
  // The text of an Entry changed. The Change gives the location of the Entry
  // and the new text.
  | { kind: 'transcribe'; volume: string; image: number; text: string | null }
  // The Box of an Entry moved. The Change gives the new location.
  | { kind: 'move'; volume: string; image: number }
  // The Role of a person in an Entry changed. `from` and `to` are GEDCOM
  // citation ROLE values, or null for no Role.
  | {
      kind: 'role';
      volume: string;
      image: number;
      from: string | null;
      to: string | null;
    }
  // The Event that an Entry records changed. Null means no Event.
  | {
      kind: 'event';
      volume: string;
      image: number;
      from: EntryEvent | null;
      to: EntryEvent;
    }
  // The text of a Citation with no Entry changed. The Change gives what the
  // Citation cites and the new text.
  | { kind: 'retext'; cited: string | null; text: string | null }
  // A Tag was made or its Box moved ('tag'), or a Tag was removed ('untag'), in
  // the named Photo.
  | { kind: 'tag'; photo: string; moved: boolean }
  | { kind: 'untag'; photo: string }
  // A person chose the named Photo as the portrait of the person.
  | { kind: 'portrait'; photo: string }
  // A Photo was added from disk, or deleted. The Change names the file. A
  // delete also gives the number of people on the Photo.
  | { kind: 'photo'; did: 'add'; photo: string }
  | { kind: 'photo'; did: 'delete'; photo: string; people: number }
  // A Fact was added, changed or deleted. The Change gives its tag and its
  // words before and after (factWords). Null means no Fact.
  | {
      kind: 'fact';
      did: 'add' | 'edit' | 'delete';
      tag: string;
      was: string | null;
      now: string | null;
    }
  // A Citation started or stopped to support a Fact of its person. The Change
  // gives the tag and the words of the Fact at that time (factWords).
  | {
      kind: 'support';
      did: 'add' | 'remove';
      tag: string;
      fact: string | null;
    }
  // A change to the relatives of a person. `of` names the other people with
  // their names at that time.
  //
  // - 'add': a new person was added as a relative. 'link': a person already in
  //   the tree was linked.
  // - 'unlink': a person was removed from a family as a child, or as a parent
  //   ('spouse').
  // - 'move': a person moved to another family, as a child or a parent.
  | {
      kind: 'person';
      did: 'add' | 'link' | 'unlink' | 'move';
      relation: Relation;
      of: string;
    }
  // The name and the sex of a person changed. The Change gives the words before
  // and after: "Matti Virtanen, male".
  | { kind: 'person'; did: 'edit'; was: string; now: string }
  // A person was deleted. `who` on the Change gives the name of the person.
  | { kind: 'person'; did: 'delete' }
  | { kind: 'import'; file: string }
  // A new dataset. It started with its first person, and the Change is on that
  // person. Or it copied the people of another dataset, and the Change is on no
  // person.
  | { kind: 'new-dataset'; copied?: { from: string; people: number } }
  // A script moved the address of some Facts into their place (ADR-0023).
  // MyHeritage wrote residences with only an address. The script is now
  // removed.
  | { kind: 'addresses-to-places'; facts: number }
  // A script wrote the places of some Facts in one form (ADR-0024). For
  // example, it removed "Suomi" or the province. The script is now removed.
  | { kind: 'places-tidied'; facts: number }
  | {
      kind: 'switch-filming';
      volume: string;
      from: number;
      to: number;
      stale: number;
    };

// The target of a Change: a target of a Reminder, a Citation, or a Photo. A
// Photo also gives the tagged or untagged person.
export type ChangeOn =
  On | { kind: 'photo'; personId: number; photoId: number };

// An action in the app that changed the dataset. `at` is the time (ISO 8601).
// `on` is null when the Change had no target, or the target is gone. `who`
// gives the name that its person had then. `via` is 'assistant' for a Change
// through the assistant, and null for a Change by hand.
export interface Change {
  id: number;
  at: string;
  what: ChangeWhat;
  on: ChangeOn | null;
  who: string | null;
  via: ChangeVia | null;
}

// How a Change was made, when not by hand. 'assistant' means that a person
// applied a Proposal of the assistant.
export type ChangeVia = 'assistant';

// A change to a Reminder: its text, or its done state.
export interface ReminderChange {
  text?: string;
  done?: boolean;
}

// The source of the Anthropic credentials of the assistant. 'saved' is a key in
// the credential store of the system. 'environment' is the environment. Null
// means no source yet.
export interface AssistantKeyStatus {
  source: 'saved' | 'environment' | null;
}

// The cost of the requests to Claude: the number of requests, the tokens and
// the dollars. `dollars` is null when the app does not know the price of the
// model.
export interface Spend {
  calls: number;
  inputTokens: number;
  outputTokens: number;
  dollars: number | null;
}

// The reason why a turn of the assistant ended. 'too-long' means that the
// answer reached the length limit. 'too-many-steps' means that the turn asked
// for more steps than the limit.
export type AssistantTurnEnd =
  'answered' | 'declined' | 'too-long' | 'too-many-steps';

// The events that the assistant sends while a turn runs. They give the
// conversation, each piece of the answer, the data that it reads, and what it
// proposes or withdraws. They also give where it moves the view, and how the
// turn ended with the cost so far. An 'error' event gives the reason for a
// failure.
export type AssistantEvent =
  | { type: 'conversation'; id: string }
  | { type: 'text'; text: string }
  | { type: 'reading'; label: string }
  | { type: 'proposed'; item: ProposalItem }
  | { type: 'withdrawn'; id: number }
  | { type: 'shown'; on: ShowOn; label: string }
  | { type: 'done'; spend: Spend; ended: AssistantTurnEnd }
  | { type: 'error'; message: string };

// The target when the assistant moves the view: a person to select, or a
// Citation of a person to open in the Scan viewer.
export type ShowOn = Extract<On, { kind: 'person' | 'citation' }>;

// One change that the assistant proposes. The person ticks it and applies it.
// `label` tells the change in words, and `reason` tells why. One item can also
// be a batch of changes. The id is the position of the item in the Proposal of
// the conversation, from 1.
export interface ProposalItem {
  id: number;
  label: string;
  reason: string;
  // The first changes of a batch, in words. A single change has no examples.
  examples: string[];
  // A new dataset that the item makes, to open after the apply.
  opens?: { slug: string; name: string };
}

// The result of applying the ticked items. Each outcome is done, or refused
// with a reason. `backup` is the copy of the dataset that the app makes first
// for a large Proposal.
export interface Applied {
  outcomes: Array<{ id: number; refused: string | null }>;
  backup: string | null;
}

// A question to the assistant. `conversation` is the id of the conversation, or
// null for a new one. `personId` is the person on screen, or null. `onChart`
// lists everyone that the chart draws. The answer uses the choices in Settings.
export interface AssistantQuestion extends AssistantChoice {
  conversation: string | null;
  text: string;
  personId: number | null;
  onChart: number[];
}
