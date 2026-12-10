// The Photos and the viewer of the tests of the Photo viewer. Made-up data.

import { memoryDatasetApi } from '@/client/common/data/dataset-api/memory';
import { openSelected } from '@/client/common/state/people/selected';
import type { PersonDetails, PhotoRow } from '@/shared/types';

import { openPhotos } from '.';
import { openPhotoViewer } from './viewer';
import type { PhotoViewer } from './viewer';

export const BOX = { left: 1, top: 2, width: 3, height: 4 };
export const PORTRAIT: PhotoRow = {
  id: 10,
  path: 'a.jpg',
  people: [{ personId: 1, box: null }],
  origin: null,
  title: null,
  description: null,
  date: null,
  place: null
};
export const GROUP: PhotoRow = {
  id: 11,
  path: 'b.jpg',
  people: [
    { personId: 1, box: BOX },
    { personId: 2, box: BOX }
  ],
  origin: null,
  title: null,
  description: null,
  date: null,
  place: null
};

export function person(id: number, photos: PhotoRow[]): PersonDetails {
  return {
    id,
    name: null,
    sex: null,
    facts: [],
    marriages: [],
    notes: [],
    citations: [],
    photos
  };
}

export async function opened() {
  const api = memoryDatasetApi({
    details: { 1: person(1, [PORTRAIT, GROUP]), 2: person(2, [GROUP]) }
  });
  const selected = openSelected(api, { grace: 0 });
  await selected.select(1);
  return openPhotoViewer(api, selected, openPhotos(api));
}

export function pendingOf(viewer: PhotoViewer) {
  const mode = viewer.mode.get();
  return mode?.kind === 'tagging' ? mode.tag : null;
}

export function removingOf(viewer: PhotoViewer) {
  const mode = viewer.mode.get();
  return mode?.kind === 'removing' ? mode.personId : null;
}

export function versionOf(viewer: PhotoViewer) {
  const mode = viewer.mode.get();
  return mode?.kind === 'version' ? mode.version : null;
}
