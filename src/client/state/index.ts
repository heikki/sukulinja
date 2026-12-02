// The app state of a dataset: one store for each concern, built over its
// Dataset API. The app gives it to the screens (ADR-0012).

import { createContext } from '@lit/context';

import type { DatasetApi } from '@/client/dataset-api';
import { openAppApi } from '@/client/dataset-api/app';
import type { AppApi } from '@/client/dataset-api/app';

import { openAssistant } from './assistant';
import type { Assistant } from './assistant';
import { openChanges } from './changes';
import type { Changes } from './changes';
import { openChart } from './chart';
import type { Chart } from './chart';
import { openFacts } from './facts';
import type { Facts } from './facts';
import { pageWork } from './page-work';
import { openPersonEdits } from './person-edits';
import type { PersonEdits } from './person-edits';
import { openPhotoViewer } from './photo-viewer';
import type { PhotoViewer } from './photo-viewer';
import { openPhotos } from './photos';
import type { Photos } from './photos';
import { openReminders } from './reminders';
import type { Reminders } from './reminders';
import { openSelected } from './selected';
import type { Selected } from './selected';
import { openViewer } from './viewer';
import type { Viewer } from './viewer';
import { openVolumes } from './volumes';
import type { Volumes } from './volumes';

export type { Assistant, Exchange, ProposedItem } from './assistant';
export type { Changes } from './changes';
export type { Chart, ChartView, UrlView } from './chart';
export type { Facts } from './facts';
export type { Selected } from './selected';
export { lineKey, NO_TYPED } from './entry-lines';
export type { TypedFields } from './entry-lines';
export type { LinkStatus, Source, SourceGroup } from './sources';
export type { Confirming } from './confirming';
export type { PendingTag, PhotosFrom, PhotoViewer } from './photo-viewer';
export type { Photos } from './photos';
export type { PersonEdits } from './person-edits';
export type { Reminders } from './reminders';
export type {
  ImageOpen,
  LeaveAnswer,
  LinkOpen,
  PendingChange,
  PendingCite,
  Viewer
} from './viewer';

// The calls outside a dataset. The app gives them on every page, also on the
// chooser. The install-wide screens (Settings) use them, not the state of a
// dataset.
export const appApi = createContext<AppApi>(Symbol('app-api'));

export interface AppState {
  api: DatasetApi;
  // The calls outside a dataset, which all datasets share: the parishes, the
  // church books, Storage and the key of the assistant.
  app: AppApi;
  selected: Selected;
  // The view of the Scan viewer. It depends on `selected`, but `selected` does
  // not depend on it.
  viewer: Viewer;
  // The Photo in the Photo viewer. Only one viewer is open at a time.
  photoViewer: PhotoViewer;
  // Every Photo, as the Photos view lists them.
  photos: Photos;
  // The view of the Volumes tab, and the actions of its rows.
  volumes: Volumes;
  // The people, Root, and the selection of a person. A selection moves
  // `selected`, then the viewer.
  chart: Chart;
  // The Reminders of the dataset.
  reminders: Reminders;
  // The actions in the app on the dataset.
  changes: Changes;
  // Adds, changes and deletes the Facts of the Selected person.
  facts: Facts;
  // Adds people to the tree as relatives of a person, and changes them.
  personEdits: PersonEdits;
  // The conversation with the assistant.
  assistant: Assistant;
}

export function openAppState(
  api: DatasetApi,
  app: AppApi = openAppApi()
): AppState {
  const selected = openSelected(api);
  const photos = openPhotos(api);
  const photoViewer = openPhotoViewer(api, selected, photos, {
    // A Tag can be the crop of a portrait.
    tagged: () => {
      void chart.reloadPeople();
    }
  });
  const viewer = openViewer(api, selected, {
    opening: photoViewer.close,
    // A saved Entry can make people and Facts.
    treeChanged: () => {
      void chart.relinked();
    },
    tree: () => chart.people.get()
  });
  const chart = openChart(api, selected, viewer, photoViewer);
  const facts = openFacts(api, selected, {
    // A birth or death gives the years on a card.
    saved: () => {
      void chart.reloadPeople();
    }
  });
  const reminders = openReminders(api);
  return {
    api,
    app,
    selected,
    viewer,
    photoViewer,
    photos,
    volumes: openVolumes({ api, app, pages: pageWork(api, viewer) }),
    chart,
    reminders,
    changes: openChanges(api),
    facts,
    personEdits: openPersonEdits(api, chart, selected),
    // An applied Proposal can change any person, their families, and the
    // Reminders.
    assistant: openAssistant(api, {
      applied: () => {
        void Promise.all([chart.relinked(), selected.refresh()]);
        reminders.reload();
      },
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
