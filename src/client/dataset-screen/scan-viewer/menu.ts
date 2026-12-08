import type { MenuItem } from '@/client/common/components/context-menu';
import { volumeTitle } from '@/client/common/data/link-labels';
import type { Viewer } from '@/client/common/state';
import { imageLabel } from '@/client/common/state/on';
import { referenceName } from '@/shared/books';
import type { CitationRow } from '@/shared/types';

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
//     the Image. For a saved Entry on another Image, the item is Move entry. It
//     names the Selected person (`who`), the Volume and the page of the Entry.
//     With a pending Box on another Image, the item is Move Box here, also
//     with no source.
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
    editBox: () => void;
    cite: () => void;
    remind: () => void;
    locate?: VisionFind;
  },
  who: string | null = null
) {
  const remind: MenuItem[] =
    viewer.change.pending.get() === null && viewer.fileIdHere() !== null
      ? [{ label: 'Add reminder…', run: open.remind }]
      : [];
  if (where.onBox) {
    return [...boxItems(viewer, open.editBox), ...remind];
  }
  const items: MenuItem[] = [];
  if (where.canBox) {
    items.push(...placeItems(viewer, open.placeBox, who));
    if (viewer.change.pending.get() === null) {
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

function placeItems(
  viewer: Viewer,
  placeBox: () => void,
  who: string | null
): MenuItem[] {
  const pending = viewer.change.pending.get() !== null;
  const placeable = viewer.source.get() !== null || pending;
  if (!placeable || viewer.change.boxHere.get() !== null) return [];
  const kind = viewer.change.pending.get()?.kind;
  const label = pending
    ? 'Move Box here'
    : movesEntry(viewer)
      ? 'Move entry'
      : 'Place entry';
  return [
    {
      label,
      // The Box of a new Entry has nothing to do with the source.
      detail: kind === 'new' ? undefined : placedLines(viewer, who),
      hover: viewer.setPlacing,
      run: placeBox
    }
  ];
}

// It does not change the Link of the source.
function volumeItems(viewer: Viewer, chooseVolume: () => void): MenuItem[] {
  return viewer.volume.get() === null
    ? []
    : [{ label: 'Change Volume…', run: chooseVolume }];
}

interface VisionFind {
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
  if (find === undefined || viewer.change.pending.get() !== null) return [];
  const batch = viewer.vision.batch.get();
  if (batch !== null && 'searching' in batch) return [];
  const items: MenuItem[] = [];
  const here = viewer.vision.estimates.get().length;
  if (here > 0) {
    items.push({
      label: 'Locate estimates on this Image',
      detail: `${peopleWords(here)} · Vision Match · ${find.model}`,
      run: find.run
    });
  }
  const inVolume = viewer.vision.estimatesInVolume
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

// True when the item moves the saved Entry of the source to this Image.
function movesEntry(viewer: Viewer) {
  const pending = viewer.change.pending.get();
  if (pending !== null) return pending.kind === 'edit';
  const shown = viewer.source.get();
  if (shown === null || shown.link?.precision !== 'entry') return false;
  const { entryId } = shown.citation;
  const rows = viewer.citations.get();
  return (
    entryId !== null &&
    Array.isArray(rows) &&
    rows.some((r) => r.citation.entryId === entryId)
  );
}

// An unknown part is not included. A record gives its own name. A moved Entry
// names the Selected person.
function placedLines(viewer: Viewer, who: string | null) {
  const record = viewer.source.get()?.citation.record?.name;
  const named = record ?? (movesEntry(viewer) ? who : null) ?? '';
  const lines = [named, sourceName(viewer) ?? ''].filter((l) => l !== '');
  return lines.length === 0 ? undefined : lines;
}

function sourceName(viewer: Viewer) {
  const source = viewer.source.get();
  if (source === null) return null;
  const { citation, link } = source;
  if (citation.entryId !== null && link?.precision === 'entry') {
    return entryName(citation, link);
  }
  const name = referenceName(citation);
  if (name !== null || link === null) return name;
  if (link.precision === 'volume') return volumeTitle(link.volume);
  return imageLabel(link.volume, link.image);
}

// An Entry gives the page from its Page field, else its Image. The page of its
// reference can be another page.
function entryName(
  citation: CitationRow,
  link: { volume: string; image: number }
) {
  const page = citation.fields?.page ?? null;
  const at = page === null ? `Image ${link.image}` : `p.\u00a0${page}`;
  return `${volumeTitle(link.volume)}\u00a0· ${at}`;
}

// A saved Box has no items while a change is pending on another Image.
function boxItems(viewer: Viewer, editBox: () => void): MenuItem[] {
  if (viewer.change.boxPending.get()) {
    return [{ label: 'Discard changes', run: viewer.change.cancel }];
  }
  if (viewer.change.pending.get() !== null) return [];
  switch (viewer.entry.kind.get()) {
    case null:
      return [];
    case 'entry': {
      const others = viewer.entry.people.get().length > 1;
      return [
        { label: 'Edit', run: viewer.change.editEntry },
        {
          label: others ? 'Delete entry' : 'Delete',
          run: viewer.change.discard
        }
      ];
    }
    case 'match':
      return [
        ...(viewer.filming.old.get()
          ? []
          : [{ label: 'Confirm', run: editBox }]),
        { label: 'Discard', run: viewer.change.discard }
      ];
    case 'hand':
      return [
        { label: 'Edit', run: editBox },
        { label: 'Discard', run: viewer.change.discard }
      ];
  }
}
