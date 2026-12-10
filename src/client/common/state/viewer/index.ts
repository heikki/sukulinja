import { computed, signal } from '@lit-labs/signals';

import type { DatasetApi } from '@/client/common/data/dataset-api';
import type { Selected } from '@/client/common/state/people/selected';
import type { Source } from '@/client/common/state/people/sources';
import { Latest } from '@/client/common/state/store';
import type { Readable } from '@/client/common/state/store';
import type { Box, Rescan, VolumeChoice, VolumeCitation } from '@/shared/types';

import { confirmingSource } from './confirming';
import type { Confirming } from './confirming';
import { entryBox } from './entry-box';
import type { EntryBox } from './entry-box';
import type { EntryForm, PendingChange } from './entry/form';
import { pageOfBox } from './entry/lines';
import { NO_PEOPLE } from './entry/people';
import { visionBatching } from './entry/vision-batch';
import type { VisionSearch } from './entry/vision-batch';
import { volumePagesOf } from './entry/volume-pages';
import type { ShownPages } from './entry/volume-pages';
import { filmingOf } from './filming';
import { viewerOnward } from './onward';
import { pendingChange } from './pending-change';
import type { PendingDeps } from './pending-change';
import { clampImage, fileIdOf, imageOf, placedIn } from './places';
import { shownBoxes } from './shown-boxes';
import { sourceEditing } from './source-edit';
import { linkedBeside, revealingOf, viewerOpening } from './source-open';
import type { ImageOpen, LinkOpen } from './source-open';

export type { ImageOpen, LinkOpen } from './source-open';

interface VolumeShown {
  id: string;
  label: string;
}

export type LeaveAnswer = 'discard' | 'keep';

// The view of the Scan viewer. It belongs to the Selected person (ADR-0011), so
// the selection of another person closes it. While a change is pending, every
// move away from its Volume waits for a save or a discard. These moves are an
// open of another source, a step, a show of another Volume, and a close. A
// show of another Image in the same Volume does not wait. The pending Box
// stays on its own Image.
// The pending change of the Scan viewer and the Entry pane.
export interface ViewerChange {
  pending: Readable<PendingChange | null>;
  // The entry Box on the shown Image: the pending Box, else the Box of the
  // Link.
  boxHere: Readable<Box | null>;
  boxPending: Readable<boolean>;
  // It is the Image of the pending Box when another Image shows. Else it is
  // null.
  boxAway: Readable<number | null>;
  // Shows the Image of the pending Box.
  toBox: () => void;
  // Moves the pending Box to the shown Image. The Box keeps its place, and the
  // person then drags it to the right line.
  moveHere: () => void;
  setBox: (box: Box) => void;
  // On the own Box of the source, it adjusts the Box as its Entry pane does.
  placeEntry: (box: Box) => void;
  newEntry: (box: Box) => void;
  // `notNamable` gives the people that cannot be named in it. `setText` sets
  // its text. `setInEntry` names a person in a Role in place of the old person,
  // or adds them for a Book with no Roles. `setPeople` names all people at
  // once. `drop` removes a person.
  form: EntryForm;
  // Its people, text and Box become pending, as for a new Entry.
  editEntry: () => void;
  // A move away from the Image drops it.
  discarding: Readable<boolean>;
  discard: () => void;
  // Drops the pending change and goes back to the Link. It also drops a
  // requested Discard and a refused Confirm.
  cancel: () => void;
  // Removes the Box and continues with the remaining Link on the shown Image.
  // It throws ApiError for a refusal. For a Citation from the app, it deletes
  // the Citation with its whole Entry, and the viewer closes.
  confirmDiscard: () => Promise<void>;
  // Saves the pending change as a Conversion and follows the new Link. Or it
  // makes the pending Citation and opens on it. It throws ApiError for a
  // refusal. The result is the id of its person when they are not the Selected
  // person, so the caller can select them, as for `pick`.
  save: () => Promise<number | null>;
}

export interface Viewer {
  // It is null while the viewer is closed. Each open makes a new object, also
  // for the shown target.
  opened: Readable<LinkOpen | ImageOpen | null>;
  source: Readable<LinkOpen | null>;
  volume: Readable<VolumeShown | null>;
  image: Readable<number>;
  // It is null until it comes, and after a failure.
  count: Readable<number | null>;
  fileIdHere: () => string | null;
  citations: Readable<VolumeCitation[] | null | 'failed'>;
  // It is null until it is known, and after a failure.
  archive: Readable<string | null>;
  // True when the view is away from the Image of the Link. A Link to only the
  // Volume is valid at all places in it. With no Link, the view is never away.
  away: Readable<boolean>;
  // The panel sets it.
  sourcesInView: Readable<boolean>;
  setSourcesInView: (inView: boolean) => void;
  // True when the pointer is on the menu item that places the Citation of the
  // source. Then the panel marks the source, as it does a shown source.
  placing: Readable<boolean>;
  setPlacing: (on: boolean) => void;
  // With no Link, it shows no Volume until a person chooses one. Sources
  // scrolls to it.
  open: (source: LinkOpen) => void;
  // Opens a source of the panel as `open` does: at its Link, else in a search
  // through the Volumes of its parish. Without `reveal`, as Facts opens it,
  // Sources does not scroll to it. The result is false when there is nothing to
  // open, and then nothing opens.
  openSource: (source: Source, options: { reveal: boolean }) => boolean;
  // Opens a source of an Entry with its Entry pane in an edit (source-edit.ts).
  editSource: (source: Source) => boolean;
  // The open that Sources scrolls to. Each open makes a new one, so a new open
  // of the same source scrolls again. It is null for an open with `reveal:
  // false`, and while the viewer is away from its Link.
  revealing: Readable<LinkOpen | null>;
  // The people next to the scan show as usual. Only new Citations and Reminders
  // are possible.
  openImage: (at: ImageOpen) => void;
  show: (n: number) => void;
  step: (by: 1 | -1) => void;
  // Picks a person in the viewer. The result is their id when they are not the
  // Selected person, so the picker can ask for them.
  pick: (row: VolumeCitation) => number | null;
  // Moves to a Citation of the person, as a list does. After their Links come,
  // it opens at its Link, else in a search through the Volumes of its parish.
  // When no open is possible, the view stays, or closes when it showed another
  // person. Until then, the view does not change. The result is their id when
  // they are not the Selected person, so the caller can ask for them.
  toCitation: (personId: number, citationId: number) => number | null;
  selected: (id: number) => void;
  confirm: (row: Pick<VolumeCitation, 'citation' | 'link'>) => Promise<void>;
  confirmSource: () => Promise<void>;
  // A refusal stays until the source, the Image or the Box changes.
  confirming: Readable<Confirming | null>;
  pages: ShownPages;
  setImageWidth: (width: number | null) => void;
  vision: VisionSearch;
  close: () => void;
  leaving: Readable<boolean>;
  // In the own Volume of the Link, it shows the Image of the Link. With no
  // Link, the first shown Volume opens on its first Image.
  changeVolume: (choice: VolumeChoice) => void;
  entry: EntryBox;
  // Deletes a Citation of the Selected person, as _Sources_ does (ADR-0021).
  // The viewer closes when it shows that Citation. Else the viewer reads the
  // citations of the Volume again, because a Citation of an Entry next to the
  // scan can go.
  uncite: (citationId: number) => Promise<void>;
  // Writes the text of a Citation of the Selected person, as _Sources_ does.
  // For a Citation of an Entry, it writes the text of the Entry for all its
  // Citations. The viewer reads the source and the citations of the Volume
  // again, so the Entry pane shows the new text.
  retext: (citationId: number, text: string | null) => Promise<void>;
  // `stay` runs when the user continues the edit.
  leave: (go: () => void, stay?: () => void) => void;
  answer: (answer: LeaveAnswer) => void;
  // The pending change of the Entry pane: a Box, a new or edited Entry, or a
  // Discard. `leave` and `answer` above guard a move away from it.
  change: ViewerChange;
  filming: ViewerFilming;
}

// This object handles a Re-scan of the shown Volume.
interface ViewerFilming {
  // The viewer asks about it when the Volume shows. It asks again when an Image
  // of it fails, if the first question got no answer.
  rescan: Readable<Rescan | null>;
  // Its Images that are not on disk cannot load, and it is read-only.
  old: Readable<boolean>;
  askAgain: () => void;
  imageFailed: () => Promise<void>;
  // It throws ApiError for a failure. Its Images, citations and the Links
  // reload, and the viewer follows the Link of the source there.
  switchToNew: () => Promise<void>;
  // The question comes again at the next show of the Volume.
  keep: () => void;
}

// `opening` gets a call at each open, so the Photo viewer can close.
// `tree` gives the people and families of the tree, for the names in an Entry.
type ViewerHooks = Partial<Pick<PendingDeps, 'tree'>> & {
  opening?: () => void;
};

export function openViewer(
  api: DatasetApi,
  selected: Selected,
  { opening = () => undefined, ...told }: ViewerHooks = {}
): Viewer {
  const opened = signal<LinkOpen | ImageOpen | null>(null);
  const source = computed(() => {
    const at = opened.get();
    return at !== null && 'citation' in at ? at : null;
  });
  const volume = signal<VolumeShown | null>(null);
  const image = signal(1);
  const count = signal<number | null>(null);
  let files: string[] = [];
  const citations = signal<VolumeCitation[] | null | 'failed'>(null);
  const pages = volumePagesOf(api, { volume, image }, loadCitations);
  // It separates the two pages of a spread.
  const imageWidth = signal<number | null>(null);
  const archive = signal<string | null>(null);
  const sourcesInView = signal(false);
  const placing = signal(false);
  const discarding = signal(false);
  const confirmation = confirmingSource(source, confirm);
  const batch = visionBatching({ volume, image, citations }, api, batchSettled);
  const leaving = signal(false);
  const filming = filmingOf(api, () => volume.get()?.id);
  const { oldFilming } = filming;
  let held: { go: () => void; stay?: () => void } | null = null;

  const volumeReq = new Latest();
  const citationsReq = new Latest();
  const onward = viewerOnward(selected, { openNow, open, close, closeNow });
  const changing = pendingChange({
    api,
    selected,
    source,
    placeable() {
      const shown = volume.get();
      if (shown === null || oldFilming.get()) return null;
      return { volumeId: shown.id, volume: shown.label, image: image.get() };
    },
    fileOf: (n) => fileIdOf(files[n - 1]),
    reload: loadCitations,
    citations,
    tree: told.tree ?? (() => NO_PEOPLE),
    placing() {
      discarding.set(false);
      confirmation.forget();
    },
    openLink: openNow,
    openImage: openImageNow,
    pageAt: (box) => pageOfBox(pages.sure.get(), box, imageWidth.get())
  });
  const { change: pending } = changing;
  const shown = { volume, image, source, pending };
  const { boxHere, boxPending, boxAway, away } = shownBoxes(shown);
  const reveals = revealingOf(source, away);

  // The Astia data of the Volume: its Images and its archive, in one request.
  // So the viewer names the Volume when it shows it. Until they come, the old
  // archive name stays, so the title does not flicker at each change of Volume.
  async function loadVolume(volumeId: string) {
    const shown = await volumeReq.run(
      async (signal) => await api.volume({ volumeId }, signal)
    );
    if (shown === undefined) return;
    archive.set(shown?.archive ?? null);
    if (shown === null) return;
    files = shown.images;
    count.set(files.length);
    image.set(clampImage(image.get(), files.length));
  }

  async function loadCitations(volumeId: string) {
    const [rows] = await Promise.all([
      citationsReq.run(
        async (signal) => await api.volumeCitations({ volumeId }, signal)
      ),
      pages.load(volumeId)
    ]);
    if (rows !== undefined) citations.set(rows ?? 'failed');
    edits.known();
  }

  function showNow(n: number) {
    discarding.set(false);
    confirmation.forget();
    image.set(clampImage(n, count.get()));
  }

  // A Volume that already shows stays on its Image, unless `at` gives an Image.
  function showVolume(id: string, label: string, at: number | null) {
    if (volume.get()?.id === id) {
      if (at !== null) showNow(at);
      return;
    }
    filming.forget();
    discarding.set(false);
    volume.set({ id, label });
    image.set(clampImage(at ?? 1, null));
    count.set(null);
    files = [];
    citations.set(null);
    pages.clear();
    void loadVolume(id);
    void loadCitations(id);
    void filming.ask(id);
  }

  function showNoVolume() {
    filming.forget();
    volumeReq.stop();
    citationsReq.stop();
    pages.clear();
    archive.set(null);
    volume.set(null);
    image.set(1);
    count.set(null);
    citations.set(null);
  }

  // The viewer keeps no pending change or request of it.
  function moveOff() {
    edits.forget();
    onward.moved();
    changing.drop();
    discarding.set(false);
    confirmation.forget();
  }

  function openNow(next: LinkOpen, reveal = true) {
    opening();
    moveOff();
    const at = { ...next };
    opened.set(at);
    reveals.opened(at, reveal);
    const { link } = next;
    if (link === null) showNoVolume();
    else showVolume(link.volumeId, link.volume, imageOf(link));
  }

  function openImageNow(at: ImageOpen) {
    opening();
    moveOff();
    opened.set({ ...at });
    showVolume(at.volumeId, at.volume, at.image);
  }

  // Nothing shows, so the next source opens from the start.
  function closeNow() {
    moveOff();
    held = null;
    leaving.set(false);
    opened.set(null);
    showNoVolume();
  }

  function leave(go: () => void, stay?: () => void) {
    if (pending.get() === null) {
      go();
      return;
    }
    held = stay === undefined ? { go } : { go, stay };
    leaving.set(true);
  }

  function open(next: LinkOpen) {
    leave(() => {
      openNow(next);
    });
  }

  function openSource(from: Source, { reveal }: { reveal: boolean }) {
    const next = viewerOpening(from);
    if (next === null) return false;
    leave(() => {
      openNow(next, reveal);
    });
    return true;
  }

  function openImage(at: ImageOpen) {
    leave(() => {
      openImageNow(at);
    });
  }

  function close() {
    leave(closeNow);
  }

  // A show does not wait on a pending change. It is always in this Volume. No
  // show happens while a question about a move away is open.
  function show(n: number) {
    if (leaving.get()) return;
    if (clampImage(n, count.get()) === image.get()) return;
    showNow(n);
  }

  function toBox() {
    const at = boxAway.get();
    if (at !== null) showNow(at);
  }

  function moveHere() {
    if (oldFilming.get()) return;
    const box = pending.get()?.box;
    if (box !== undefined && boxAway.get() !== null) changing.moveBox(box);
  }

  function changeVolume(choice: VolumeChoice) {
    const shown = source.get();
    if (shown === null) {
      leave(() => {
        showVolume(choice.id, choice.label, null);
      });
      return;
    }
    const { link } = shown;
    const own =
      link !== null && choice.id === link.volumeId ? imageOf(link) : null;
    leave(() => {
      showVolume(choice.id, choice.label, own);
    });
  }

  const cited = entryBox(api, selected, source, citations);
  const edits = sourceEditing({ source, citations, leave, openNow, editEntry });

  function editEntry() {
    const box = boxHere.get();
    const entryId = source.get()?.citation.entryId ?? null;
    if (box === null || entryId === null || pending.get() !== null) return;
    // The saved place goes with the edit. So a later move of the Box to
    // another Image is a move.
    const from = { image: image.get(), box };
    changing.editEntry(entryId, box, cited.people.get(), from);
  }

  function discard() {
    if (oldFilming.get()) return;
    confirmation.forget();
    if (pending.get() === null && boxHere.get() !== null) discarding.set(true);
  }

  function cancel() {
    if (pending.get() !== null) {
      changing.cancel();
      return;
    }
    discarding.set(false);
    confirmation.forget();
  }

  // The citations reload, as after a Conversion, because a removed Record pin
  // moves all people that cite the record. The viewer stays on the Image.
  async function confirmDiscard() {
    const shown = source.get();
    const at = volume.get();
    if (shown === null || at === null || !discarding.get()) return;
    if (cited.deletes.get()) {
      await cited.deleteMade(shown.citation);
      if (source.get() === shown) closeNow();
      return;
    }
    const resolved = await selected.discard(shown.citation.id, {
      volumeId: at.id,
      image: image.get()
    });
    // The faint Box stays until the citations do not have it. Else the old Box
    // shows again for a moment.
    await loadCitations(at.id);
    if (source.get() !== shown) return;
    discarding.set(false);
    const links = 'links' in resolved ? resolved.links : [];
    const link = placedIn(resolved, at.id) ?? links[0];
    if (link !== undefined) opened.set({ citation: shown.citation, link });
  }

  // A new Citation opens as a pick next to the scan does. So a person can
  // correct a wrong Image with Place entry.
  async function save() {
    const made = await changing.save();
    return made === null ? null : pick(made);
  }

  function answer(given: LeaveAnswer) {
    if (given === 'discard') changing.drop();
    const waiting = held;
    held = null;
    leaving.set(false);
    if (given === 'keep') waiting?.stay?.();
    else waiting?.go();
  }

  function step(by: 1 | -1) {
    const shown = source.get();
    if (!sourcesInView.get() || shown === null) return;
    const next = linkedBeside(selected.sources.get(), shown.citation.id, by);
    if (next !== null) open(next);
  }

  function pick(row: VolumeCitation) {
    const picked = { citation: row.citation, link: row.link };
    if (row.personId === selected.id.get()) {
      open(picked);
      return null;
    }
    onward.pick(row.personId, picked);
    return row.personId;
  }

  async function reloadShown() {
    const shown = volume.get();
    if (shown !== null) await loadCitations(shown.id);
  }

  async function uncite(citationId: number) {
    await selected.uncite(citationId);
    if (source.get()?.citation.id === citationId) closeNow();
    else await reloadShown();
  }

  async function retext(citationId: number, text: string | null) {
    await selected.retext(citationId, text);
    const shown = source.get();
    const now = selected.details
      .get()
      ?.citations.find((c) => c.id === shown?.citation.id);
    if (shown !== null && now !== undefined) {
      opened.set({ ...shown, citation: now });
    }
    await reloadShown();
  }

  async function confirm(row: Pick<VolumeCitation, 'citation' | 'link'>) {
    const shown = volume.get();
    if (shown === null || oldFilming.get()) return;
    await changing.confirm(row, shown.id);
  }

  // After a batch, the citations of the Volume reload and show the found
  // Matches. The Links of the Selected person also reload, because the batch
  // can move them. The viewer stays on the Image.
  async function batchSettled() {
    const shown = volume.get();
    await Promise.all([
      shown === null ? undefined : loadCitations(shown.id),
      selected.relink()
    ]);
  }

  async function imageFailed() {
    const shown = volume.get();
    if (shown !== null) await filming.ask(shown.id);
  }

  // The Link of the source can be on the replaced filming, so the viewer
  // follows its new Link.
  async function switchFilming() {
    const shown = volume.get();
    const opened = source.get();
    if (shown === null || !oldFilming.get()) return;
    const at = { volumeId: shown.id, volume: shown.label };
    const urls = await api.switchFilming(at);
    filming.switched();
    if (volume.get()?.id !== shown.id) return;
    files = urls;
    count.set(urls.length);
    image.set(clampImage(image.get(), urls.length));
    await Promise.all([loadCitations(shown.id), selected.relink()]);
    const current = source.get();
    if (current === null || current !== opened) return;
    const resolved = selected.links.get().get(current.citation.id);
    const link = resolved === undefined ? null : placedIn(resolved, shown.id);
    if (link !== null) openNow({ citation: current.citation, link });
  }

  return {
    opened,
    source,
    volume,
    image,
    count,
    citations,
    archive,
    away,
    sourcesInView,
    placing,
    setPlacing(on) {
      placing.set(on);
    },
    setSourcesInView(inView) {
      sourcesInView.set(inView);
    },
    fileIdHere: () => fileIdOf(files[image.get() - 1]),
    open,
    openSource,
    editSource: edits.edit,
    revealing: reveals.revealing,
    openImage,
    show,
    step,
    pick,
    toCitation: onward.toCitation,
    selected: onward.selected,
    confirm,
    confirmSource: confirmation.run,
    confirming: confirmation.status,
    pages,
    setImageWidth(width: number | null) {
      imageWidth.set(width);
    },
    vision: batch,
    close,
    leaving,
    changeVolume,
    uncite,
    retext,
    entry: cited,
    leave,
    answer,
    change: {
      pending,
      boxHere,
      boxPending,
      boxAway,
      toBox,
      moveHere,
      setBox: changing.moveBox,
      placeEntry: changing.placeSource,
      newEntry: changing.newEntry,
      form: changing.form,
      editEntry,
      discarding,
      discard,
      cancel,
      confirmDiscard,
      save
    },
    filming: {
      rescan: filming.rescan,
      old: oldFilming,
      askAgain: filming.askAgain,
      imageFailed,
      switchToNew: switchFilming,
      keep: filming.keep
    }
  };
}
