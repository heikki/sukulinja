import { volumeTitle } from '@/client/link-labels';
import { imageLabel } from '@/client/on';
import type { Viewer } from '@/client/state';
import { referenceName } from '@/common/books';

import type { MenuItem } from '../context-menu';

// The menu items for the Link of the current source.
//
// - On its own entry Box (`onBox`), only items for that Box. A Vision Match Box
//   has a confirm, with an adjustment in its Entry pane first (`editBox`), and
//   a discard. A Conversion Box has an edit and a discard. A pending change has
//   a discard.
// - At other places, and only over the full Image (`canBox`), the items come in
//   this order:
//   - A pending Box that places the Citation of the source here, with its name
//     as the lists name it. This item does not show when its Box is already on
//     the Image.
//   - With nothing pending, a Box for a new Citation of an entry for a person.
//   - With nothing pending, a Reminder, after Astia lists the Image.
//   - A search for all estimates on the Image (ADR-0029), when Vision Match is
//     possible (`locate`) and the Image has estimates.
//   - Change Volume…, which only shows another Volume.
// - The menu of a Box also has a Reminder.
// - An Entry from the app gets its edit in its Entry pane: people, words and
//   Box together (ADR-0026). Its delete deletes the Citations of all its
//   people.
// - On an Image with no source, the menu is the same without the items of the
//   source: a new Citation, a Reminder, and the discard of the Box of a pending
//   new Citation.
export function linkItems(
  viewer: Viewer,
  where: { onBox: boolean; canBox: boolean },
  open: {
    chooseVolume: () => void;
    placeBox: () => void;
    // The Box of the source, for an adjustment, as its Entry pane does.
    editBox: () => void;
    cite: () => void;
    remind: () => void;
    // The label of the model of Vision Match, and its request for the source,
    // or for every estimate on the Image.
    locate?: VisionFind;
  }
) {
  const remind: MenuItem[] =
    viewer.pending.get() === null && viewer.fileIdHere() !== null
      ? [{ label: 'Add reminder…', run: open.remind }]
      : [];
  if (where.onBox) {
    return [...boxItems(viewer, open.editBox), ...remind];
  }
  const items: MenuItem[] = [];
  if (where.canBox) {
    if (viewer.source.get() !== null && viewer.boxHere.get() === null) {
      items.push({
        label: 'Place entry',
        detail: placedLines(viewer),
        hover: viewer.setPlacing,
        run: open.placeBox
      });
    }
    if (viewer.pending.get() === null) {
      items.push({ label: 'New entry', run: open.cite });
    }
  }
  items.push(
    ...remind,
    ...visionItems(viewer, open.locate),
    ...volumeItems(viewer, open.chooseVolume)
  );
  return items;
}

// Another Volume to show, from the Volume picker, for any source. It does not
// change the Link of the source.
function volumeItems(viewer: Viewer, chooseVolume: () => void): MenuItem[] {
  return viewer.volume.get() === null
    ? []
    : [{ label: 'Change Volume…', run: chooseVolume }];
}

// Vision Match as a menu item, with the label of the model: on the Image, or in
// the whole Volume.
export interface VisionFind {
  model: string;
  run: () => void;
  runVolume: () => void;
}

function peopleWords(n: number) {
  return n === 1 ? '1 person' : `${n} people`;
}

// The locate of every estimate on the Image with Vision Match, and of every
// estimate in the Volume (ADR-0032), while no search runs.
function visionItems(viewer: Viewer, find: VisionFind | undefined): MenuItem[] {
  if (find === undefined || viewer.pending.get() !== null) return [];
  const batch = viewer.visionBatch.get();
  if (batch !== null && 'searching' in batch) return [];
  const items: MenuItem[] = [];
  const here = viewer.estimatesHere.get().length;
  if (here > 0) {
    items.push({
      label: 'Locate estimates on this Image',
      detail: `${peopleWords(here)} · Vision Match · ${find.model}`,
      run: find.run
    });
  }
  const inVolume = viewer.estimatesInVolume
    .get()
    .reduce((sum, on) => sum + on.rows.length, 0);
  if (inVolume > 0) {
    items.push({
      label: 'Locate estimates in this Volume',
      detail: `${peopleWords(inVolume)} · ${viewer.pages.numbered.get() ? 'from its page numbers' : 'page survey first'} · ${find.model}`,
      run: find.runVolume
    });
  }
  return items;
}

// The label of the placement of the entry: the name in its record, then its
// reference. An unknown part is not included.
function placedLines(viewer: Viewer) {
  const named = viewer.source.get()?.citation.record?.name ?? '';
  const lines = [named, sourceName(viewer) ?? ''].filter((l) => l !== '');
  return lines.length === 0 ? undefined : lines;
}

// The Citation of the source by its reference. For a Citation from the app, by
// its Image.
export function sourceName(viewer: Viewer) {
  const source = viewer.source.get();
  if (source === null) return null;
  const { citation, link } = source;
  const name = referenceName(citation);
  if (name !== null || link === null) return name;
  if (link.precision === 'volume') return volumeTitle(link.volume);
  return imageLabel(link.volume, link.image);
}

function boxItems(viewer: Viewer, editBox: () => void): MenuItem[] {
  if (viewer.boxPending.get()) {
    return [{ label: 'Discard changes', run: viewer.cancel }];
  }
  switch (viewer.entry.kind.get()) {
    case null:
      return [];
    case 'entry': {
      const others = viewer.entry.people.get().length > 1;
      return [
        { label: 'Edit', run: viewer.editEntry },
        { label: others ? 'Delete entry' : 'Delete', run: viewer.discard }
      ];
    }
    case 'match':
      return [
        ...(viewer.oldFilming.get()
          ? []
          : [{ label: 'Confirm', run: editBox }]),
        { label: 'Discard', run: viewer.discard }
      ];
    case 'hand':
      return [
        { label: 'Edit', run: editBox },
        { label: 'Discard', run: viewer.discard }
      ];
  }
}
