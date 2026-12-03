import { html } from 'lit';

import type { VolumesRow } from '@/common/types';

import '@/client/shared/components/ask';

import type { Ask } from '@/client/shared/components/ask';
import { volumeCode } from '@/client/shared/data/volume-labels';
import { formatBytes } from '@/client/shared/ui/bytes';

export function renderLeaveDialog({
  book,
  confirm,
  cancel
}: {
  book: VolumesRow;
  confirm: () => void;
  cancel: () => void;
}) {
  const name = volumeCode(book.label);
  const ask: Ask = {
    title: `Remove ${name}?`,
    text:
      book.onDisk.bytes > 0
        ? html`All its images will be removed:
            <strong>${formatBytes(book.onDisk.bytes)}</strong> on disk, and any
            in the offload folder.`
        : html`All its images in the offload folder will be removed.`,
    step: 'Remove',
    tone: 'danger'
  };
  return html`<sl-ask
    .ask=${ask}
    @cancel=${cancel}
    @confirm=${confirm}
  ></sl-ask>`;
}
