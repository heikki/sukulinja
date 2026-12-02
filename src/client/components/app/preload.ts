import type { AppApi } from '@/client/dataset-api/app';
import type { AppState } from '@/client/state';

import { preloadPhotos } from '../photos-list';
import { preloadSettings } from '../settings/known';

// Asks for data early, when a page opens. So a popover or tab draws immediately
// at its full size at the first open, and does not grow as answers come. Every
// page, also the chooser, asks for the rows of Settings. Each dataset asks for
// its Volumes and Photos. Each answer goes where its screen looks first. The
// screen still asks again when it opens.
export function preload(app: AppApi, dataset: AppState | null) {
  preloadSettings(app);
  if (dataset === null) return;
  void dataset.volumes.preload();
  preloadPhotos(dataset);
}
