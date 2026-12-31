import type { PageNumbering } from './page-numbering';
import type {
  DownloadStatus,
  StorageStatus,
  StorageSteps,
  VolumeOnDisk
} from './storage';

// The kind of church book: rippikirja (communion book), lastenkirja (children's
// book), baptisms, marriages or burials.
export type BookKind = 'rippi' | 'lasten' | 'kastetut' | 'vihityt' | 'haudatut';

export interface Years {
  from: number;
  to: number;
}

export type LifeStage = 'birth' | 'childhood' | 'life' | 'marriage' | 'death';

// The Entry is in some years, in the parishes that the places of the Facts
// name.
export interface ExpectedEntry {
  kind: BookKind;
  of: LifeStage;
  years: Years;
  // True when a Fact does not give all the years. For example, a life with no
  // death runs to the last year that a Fact gives.
  estimated: boolean;
  // The place of its own Fact is first.
  places: string[];
}

// A parish where the app looks for an Expected entry. `parish` is the name in
// the first spelling of the parishes ("Pieksämäki"). If there is no such name,
// it is the title of the archive.
interface LookedParish extends ChurchBookArchive {
  parish: string;
}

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

// The nearest Volumes come first, then the others by years. `volumes` is empty
// when no Volume covers the years, or when the app knows no parish for the
// places.
export interface BookSuggestion {
  expected: ExpectedEntry;
  parishes: LookedParish[];
  volumes: SuggestedVolume[];
}

export interface VolumeChoice {
  id: string;
  label: string;
  years: Years | null;
}

// `fits` holds the Volumes that the years or the Record range give. `others`
// holds the rest, by years.
export interface VolumeChoices {
  fits: VolumeChoice[];
  others: VolumeChoice[];
}

// `title` is the title in Astia ("Juvan seurakunnan arkisto"), the same as
// `archive` in a Link. When Astia does not give the title, `title` is the id.
export interface ChurchBookArchive {
  archiveId: string;
  title: string;
}

// The Images of the Volume come from SSHY, because Astia had none when the app
// first showed them. `astiaHas` is true when Astia now has Images of the Volume
// too.
export interface AtSshy {
  astiaHas: boolean;
}

// The switch of SSHY in Settings, and the username of the person there. The
// username is null when the switch is off, or when the app has no login.
export interface SshyLoginStatus {
  on: boolean;
  user: string | null;
}

// One row of the `churchBooks` operation: a Volume of the parish, in the Astia
// order. The row tells what is on disk and gives the download, if there is one.
export interface ChurchBookVolume {
  id: string;
  label: string;
  // Each is null when the label does not give it.
  kind: BookKind | null;
  years: Years | null;
  // True when the app can show the Images of the Volume, from Astia or from
  // SSHY.
  digitized: boolean;
  // It is null when the Images come from Astia, and when there are none.
  sshy: AtSshy | null;
  onDisk: VolumeOnDisk;
  download: DownloadStatus | null;
  // The full-size Images and bytes that an Offloaded Volume moved away. An
  // Offloaded Volume keeps only its cited Images and gets no other Images. The
  // value is null for other Volumes.
  offloaded: { images: number; bytes: number } | null;
  next: StorageSteps;
}

// The row gives the id and the title of its archive. `cited` is the number of
// Citations of the dataset that link into it. `added` is true when a person
// added it to the list by hand. A Volume with no linked Citations is on the
// list only when a person added it. A person can remove it.
export interface ListedBook extends ChurchBookVolume {
  archiveId: string;
  archive: string;
  cited: number;
  added: boolean;
}

// The Volume is on the Book list of the dataset. Or it is on the list of
// another dataset, or this computer has files of it (`onList` false).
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

// `rows` gives the Book list first, by archive. Then it gives the Volumes of
// the other datasets and the other Volumes on this computer. `listed` is false
// when the app cannot make the Book list, for example when it cannot reach
// Astia. `storage` tells how full Storage is.
export interface VolumesView {
  rows: VolumesRow[];
  listed: boolean;
  storage: StorageStatus;
}
