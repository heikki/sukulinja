import type { DatasetApi } from '@/client/common/data/dataset-api';
import type { Viewer } from '@/client/common/state/viewer';
import type { ClaudeModel } from '@/shared/assistant-choices';
import { pageCounts } from '@/shared/page-numbering';
import type { PageMark, VolumesRow } from '@/shared/types';

// The work from the page numbers menu of a Volume. A survey or a clear first
// shows the Volume in the Scan viewer, which shows the result. The viewer also
// gets each mark, because it can show the Volume.
function at(book: VolumesRow) {
  return { volumeId: book.id, volume: book.label };
}

export type PageWork = ReturnType<typeof pageWork>;

export function pageWork(
  api: Pick<DatasetApi, 'volumePages' | 'markPages'>,
  viewer: Pick<Viewer, 'volume' | 'openImage' | 'pages' | 'vision'>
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
    async counts(book: VolumesRow) {
      const { images } = await api.volumePages(at(book));
      return pageCounts(images);
    },
    async mark(book: VolumesRow, as: PageMark | null) {
      await api.markPages({ ...at(book), as });
      if (shown(book)) await viewer.pages.load(book.id);
    },
    async survey(book: VolumesRow, model: ClaudeModel) {
      if (show(book)) await viewer.vision.surveyPages(model);
    },
    async clear(book: VolumesRow) {
      if (show(book)) await viewer.pages.clearVolume();
    }
  };
}
