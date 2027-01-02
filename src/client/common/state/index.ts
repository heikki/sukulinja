// The app state of a dataset: one store for each concern, built over its
// Dataset API. The app gives it to the screens (ADR-0012).

import { createContext } from '@lit/context';

import type { DatasetApi } from '@/client/common/data/dataset-api';
import { openAppApi } from '@/client/common/data/dataset-api/app';
import type { AppApi } from '@/client/common/data/dataset-api/app';
import { APP_OPERATIONS, OPERATIONS } from '@/shared/operations';
import type { Shown } from '@/shared/operations';

import { openChart } from './chart';
import type { Chart } from './chart';
import { openPersonEdits } from './chart/person-edits';
import type { PersonEdits } from './chart/person-edits';
import { openAssistant } from './corner/assistant';
import type { Assistant } from './corner/assistant';
import { openChanges } from './corner/changes';
import type { Changes } from './corner/changes';
import { pageWork } from './corner/page-work';
import { openReminders } from './corner/reminders';
import type { Reminders } from './corner/reminders';
import { openVolumes } from './corner/volumes';
import type { Volumes } from './corner/volumes';
import { openFacts } from './people/facts';
import type { Facts } from './people/facts';
import { openNotes } from './people/notes';
import type { Notes } from './people/notes';
import { openSelected } from './people/selected';
import type { Selected } from './people/selected';
import { openTree } from './people/tree';
import type { Tree } from './people/tree';
import { openPhotos } from './photos';
import type { Photos } from './photos';
import { openNewPhotos } from './photos/new-photos';
import type { NewPhotos } from './photos/new-photos';
import { openPhotoViewer } from './photos/viewer';
import type { PhotoViewer } from './photos/viewer';
import { rereading } from './refresh';
import type { Writing } from './refresh';
import { openViewer } from './viewer';
import type { Viewer } from './viewer';

export type { Assistant, Exchange, ProposedItem } from './corner/assistant';
export type { Changes } from './corner/changes';
export type { Chart, ChartView, UrlView } from './chart';
export type { FamilyIndices, People, Tree } from './people/tree';
export type { Facts } from './people/facts';
export type { Notes } from './people/notes';
export type { Selected } from './people/selected';
export { NO_TYPED } from './viewer/entry/lines';
export type { EntryLine, TypedFields } from './viewer/entry/lines';
export type { LinkStatus, Source, SourceGroup } from './people/sources';
export type { Confirming } from './viewer/confirming';
export { busy } from './photos/viewer';
export type {
  NewVersion,
  PendingTag,
  PhotoAction,
  PhotoMode,
  PhotosFrom,
  PhotoViewer
} from './photos/viewer';
export type { Photos } from './photos';
export type { NewPhotos } from './photos/new-photos';
export type { PersonEdits } from './chart/person-edits';
export type { Reminders } from './corner/reminders';
export type { ImageOpen, LeaveAnswer, LinkOpen, Viewer } from './viewer';
export type { Locks, PendingChange, PendingCite } from './viewer/entry/form';
export type { RoleChoice } from './viewer/entry/role-choices';

// The app gives them on every page, also on the chooser. The install-wide
// screens (Settings) use them, not the state of a dataset.
export const appApi = createContext<AppApi>(Symbol('app-api'));

export interface AppState {
  api: DatasetApi;
  app: AppApi;
  // The people and the families. The chart and the screens read them here.
  tree: Tree;
  selected: Selected;
  // It depends on `selected`, but `selected` does not depend on it.
  viewer: Viewer;
  // Only one viewer is open at a time.
  photoViewer: PhotoViewer;
  photos: Photos;
  newPhotos: NewPhotos;
  volumes: Volumes;
  // A selection moves `selected`, then the viewer.
  chart: Chart;
  reminders: Reminders;
  changes: Changes;
  facts: Facts;
  notes: Notes;
  personEdits: PersonEdits;
  assistant: Assistant;
}

// `writing` gets the number of writes of both APIs that are not done.
export function openAppState(
  written: DatasetApi,
  writtenApp: AppApi = openAppApi(),
  writing: Writing = () => undefined
): AppState {
  const counts = { api: 0, app: 0 };
  function count(key: keyof typeof counts): Writing {
    return (n) => {
      counts[key] = n;
      writing(counts.api + counts.app);
    };
  }
  // Each store gets these. After a write, they read the changed data again.
  const api = rereading(written, OPERATIONS, reread, count('api'));
  const app = rereading(writtenApp, APP_OPERATIONS, reread, count('app'));
  const tree = openTree(api);
  const selected = openSelected(api);
  const photos = openPhotos(api);
  const photoViewer = openPhotoViewer(api, selected, photos);
  const viewer = openViewer(api, selected, {
    opening: photoViewer.close,
    tree: () => tree.people.get()
  });
  const chart = openChart(tree, selected, viewer, photoViewer);
  const newPhotos = openNewPhotos(api, {
    photos,
    photoViewer,
    scanPending: () => viewer.change.pending.get() !== null,
    show: (photo) => {
      chart.openPhoto(photo, 'all');
    }
  });
  const reminders = openReminders(api);

  function valueOf<T>(read: PromiseSettledResult<T | null>) {
    return read.status === 'fulfilled' ? read.value : null;
  }

  // The whole tree, or only the people of the cards, or nothing.
  async function readTree(shown: ReadonlySet<Shown>) {
    if (shown.has('tree')) await tree.read();
    else if (shown.has('cards')) await tree.readPersons();
  }

  async function reread(shown: ReadonlySet<Shown>) {
    if (shown.has('reminders')) reminders.reload();
    // Each read ends before the first failure goes on.
    const [photoRows, treeRead, person] = await Promise.allSettled([
      shown.has('photos') ? photos.refresh() : null,
      readTree(shown),
      shown.has('person') ? selected.refresh() : null
    ]);
    // The Photo viewer gets only the Photos that came now.
    photoViewer.changed([
      ...(valueOf(photoRows) ?? []),
      ...(valueOf(person)?.photos ?? [])
    ]);
    for (const read of [photoRows, treeRead, person]) {
      if (read.status === 'rejected') throw read.reason;
    }
  }

  return {
    api,
    app,
    tree,
    selected,
    viewer,
    photoViewer,
    photos,
    newPhotos,
    volumes: openVolumes({ api, app, pages: pageWork(api, viewer) }),
    chart,
    reminders,
    changes: openChanges(api),
    facts: openFacts(api, selected),
    notes: openNotes(api, selected),
    personEdits: openPersonEdits(api, tree, chart),
    assistant: openAssistant(api, {
      // As a list goes to its target.
      show: (on) => {
        if (on.kind === 'citation') {
          chart.toCitation(on.personId, on.citationId);
        } else chart.select(on.personId);
      }
    })
  };
}

export const appState = createContext<AppState>(Symbol('app-state'));
