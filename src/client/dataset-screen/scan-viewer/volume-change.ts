import { html } from 'lit';

import type { VolumeOpen } from '@/client/common/components/volume-picker/picker';
import type { Viewer } from '@/client/common/state';

import '@/client/common/components/volume-picker/picker';

// It opens on the parish and series of the shown Volume, with the Volumes that
// the reference of its source fits on top. An opened Volume shows, without a
// change to the Link of the source. In both cases, it sends `close`. With no
// shown Volume, it opens on the parish of `archive`.
export function renderVolumeChange(
  viewer: Viewer,
  close: () => void,
  archive: string | null = null
) {
  const volume = viewer.volume.get();
  const citation = viewer.source.get()?.citation ?? null;
  return html`<sl-volume-picker
    heading="Change volume"
    subtitle="show another Volume, or add one to this tree's list"
    .shown=${
      volume === null
        ? { volumeId: null, archive }
        : { volumeId: volume.id, archive: viewer.archive.get() }
    }
    .citationId=${citation?.churchBook === true ? citation.id : null}
    @open-volume=${(e: CustomEvent<VolumeOpen>) => {
      viewer.changeVolume({
        id: e.detail.volumeId,
        label: e.detail.label,
        years: null
      });
      close();
    }}
    @close=${close}
  ></sl-volume-picker>`;
}
