// The app state of a dataset: one store for each concern, built over its
// Dataset API. The app gives it to the screens (ADR-0012).

import { createContext } from '@lit/context';

import type { DatasetApi } from '@/client/common/data/dataset-api';
import { openAppApi } from '@/client/common/data/dataset-api/app';
import type { AppApi } from '@/client/common/data/dataset-api/app';
import { APP_OPERATIONS, OPERATIONS } from '@/shared/operations';
import type { Shown } from '@/shared/operations';

import { openAssistant } from './assistant';
import type { Assistant } from './assistant';
import { openChanges } from './changes';
import type { Changes } from './changes';
import { openChart } from './chart';
import type { Chart } from './chart';
import { openFacts } from './facts';
import type { Facts } from './facts';
import { openPersonEdits } from './person-edits';
import type { PersonEdits } from './person-edits';
import { openPhotoViewer } from './photo-viewer';
import type { PhotoViewer } from './photo-viewer';
import { openPhotos } from './photos';
import type { Photos } from './photos';
import { rereading } from './refresh';
import { openReminders } from './reminders';
import type { Reminders } from './reminders';
import { openSelected } from './selected';
import type { Selected } from './selected';
import { openTree } from './tree';
import type { Tree } from './tree';
import { openViewer } from './viewer';
import type { Viewer } from './viewer';
import { pageWork } from './viewer/page-work';
import { openVolumes } from './volumes';
import type { Volumes } from './volumes';

export type { Assistant, Exchange, ProposedItem } from './assistant';
export type { Changes } from './changes';
export type { Chart, ChartView, UrlView } from './chart';
export type { FamilyIndices, People, Tree } from './tree';
export type { Facts } from './facts';
export type { Selected } from './selected';
export { NO_TYPED } from './viewer/entry-lines';
export type { EntryLine, TypedFields } from './viewer/entry-lines';
export type { LinkStatus, Source, SourceGroup } from './sources';
export type { Confirming } from './viewer/confirming';
export type { PendingTag, PhotosFrom, PhotoViewer } from './photo-viewer';
export type { Photos } from './photos';
export type { PersonEdits } from './person-edits';
export type { Reminders } from './reminders';
export type {
  ImageOpen,
  LeaveAnswer,
  LinkOpen,
  Locks,
  PendingChange,
  PendingCite,
  RoleChoice,
  Viewer
} from './viewer';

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
  volumes: Volumes;
  // A selection moves `selected`, then the viewer.
  chart: Chart;
  reminders: Reminders;
  changes: Changes;
  facts: Facts;
  personEdits: PersonEdits;
  assistant: Assistant;
}

export function openAppState(
  written: DatasetApi,
  writtenApp: AppApi = openAppApi()
): AppState {
  // Each store gets these. After a write, they read the changed data again.
  const api = rereading(written, OPERATIONS, reread);
  const app = rereading(writtenApp, APP_OPERATIONS, reread);
  const tree = openTree(api);
  const selected = openSelected(api);
  const photos = openPhotos(api);
  const photoViewer = openPhotoViewer(api, selected, photos);
  const viewer = openViewer(api, selected, {
    opening: photoViewer.close,
    tree: () => tree.people.get()
  });
  const chart = openChart(tree, selected, viewer, photoViewer);
  const reminders = openReminders(api);

  async function reread(shown: ReadonlySet<Shown>) {
    if (shown.has('photos')) photos.refresh();
    if (shown.has('reminders')) reminders.reload();
    // Each read ends before the first failure goes on.
    const reads = await Promise.allSettled([
      shown.has('tree')
        ? tree.read()
        : shown.has('cards')
          ? tree.readPersons()
          : null,
      shown.has('person') ? selected.refresh() : null
    ]);
    for (const read of reads) {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- the read's own error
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
    volumes: openVolumes({ api, app, pages: pageWork(api, viewer) }),
    chart,
    reminders,
    changes: openChanges(api),
    facts: openFacts(api, selected),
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
