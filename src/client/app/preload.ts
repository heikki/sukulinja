import { preloadSettings } from '@/client/shared/components/settings/known';
import type { AppApi } from '@/client/shared/data/dataset-api/app';
import type { AppState } from '@/client/shared/state';

import { preloadPhotos } from './dataset-screen/corner/photos';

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
