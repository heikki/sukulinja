import type { DatasetApi } from '@/client/dataset-api';
import type { ClaudeModel } from '@/common/assistant-choices';
import { pageCounts } from '@/common/page-numbering';
import type { PageMark, VolumesRow } from '@/common/types';

import type { Viewer } from './viewer';

// The work from the page numbers menu of a Volume. A survey or a clear first
// shows the Volume in the Scan viewer, which shows the result. The viewer also
// gets each mark, because it can show the Volume.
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
  // False when the viewer kept its view, because a change needs an answer.
  function show(book: VolumesRow) {
    if (!shown(book)) {
      viewer.openImage({ volumeId: book.id, volume: book.label, image: 1 });
    }
    return shown(book);
  }
  return {
    // The number of Images with pages set by hand, and with pages read or set.
    async counts(book: VolumesRow) {
      const { images } = await api.volumePages(at(book));
      return pageCounts(images);
    },
    async mark(book: VolumesRow, as: PageMark | null) {
      await api.markPages({ ...at(book), as });
      if (shown(book)) await viewer.pages.load(book.id);
    },
    // The vision model `model` surveys the Volume.
    async survey(book: VolumesRow, model: ClaudeModel) {
      if (show(book)) await viewer.surveyPagesByVision(model);
    },
    async clear(book: VolumesRow) {
      if (show(book)) await viewer.pages.clearVolume();
    }
  };
}
