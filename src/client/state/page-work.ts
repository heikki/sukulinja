import type { DatasetApi } from '@/client/dataset-api';
import type { ClaudeModel } from '@/common/assistant-choices';
import { pageCounts } from '@/common/page-numbering';
import type { PageMark, VolumesRow } from '@/common/types';

import type { Viewer } from './viewer';

// The work a Volume's page numbers menu asks for. A survey or a clearing
// first shows the Volume in the Scan viewer, which tells how it went. A
// mark is told to the viewer too, in case it shows the Volume.
function at(book: VolumesRow) {
  return { volumeId: book.id, volume: book.label };
}

export type PageWork = ReturnType<typeof pageWork>;

export function pageWork(
  api: Pick<DatasetApi, 'volumePages' | 'markPages'>,
  viewer: Pick<Viewer, 'volume' | 'openImage' | 'pages' | 'surveyPagesByVision'>
) {
  function shown(book: VolumesRow) {
    return viewer.volume.get()?.id === book.id;
  }
  // False when the viewer held on to what it showed, a change to answer.
  function show(book: VolumesRow) {
    if (!shown(book)) {
      viewer.openImage({ volumeId: book.id, volume: book.label, image: 1 });
    }
    return shown(book);
  }
  return {
    // How many Images have pages set by hand, and read or set at all.
    async counts(book: VolumesRow) {
      const { images } = await api.volumePages(at(book));
      return pageCounts(images);
    },
    async mark(book: VolumesRow, as: PageMark | null) {
      await api.markPages({ ...at(book), as });
      if (shown(book)) await viewer.pages.load(book.id);
    },
    // Surveyed by the vision model `model`.
    async survey(book: VolumesRow, model: ClaudeModel) {
      if (show(book)) await viewer.surveyPagesByVision(model);
    },
    async clear(book: VolumesRow) {
      if (show(book)) await viewer.pages.clearVolume();
    }
  };
}
