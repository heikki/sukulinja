import { computed, signal } from '@lit-labs/signals';

import type { DatasetApi } from '@/client/dataset-api';
import type { ClaudeModel } from '@/common/assistant-choices';
import type { Box, Rescan, VolumeChoice, VolumeCitation } from '@/common/types';

import { confirmingSource } from './confirming';
import type { Confirming } from './confirming';
import { entryBox } from './entry-box';
import type { EntryBox } from './entry-box';
import { pageOfBox } from './entry-lines';
import { NO_PEOPLE } from './entry-people';
import { filmingOf } from './filming';
import { Latest } from './latest';
import { viewerOnward } from './onward';
import { pendingChange } from './pending-change';
import type { PendingChange, PendingDeps } from './pending-change';
import type { EntryForm } from './pending-entry';
import { boxOn, clampImage, fileIdOf, imageOf, placedIn } from './places';
import type { Readable, Selected } from './selected';
import { linkedBeside, revealingOf, viewerOpening } from './source-open';
import type { ImageOpen, LinkOpen } from './source-open';
import type { Source } from './sources';
import { visionBatching } from './vision-batch';
import type { VisionBatch } from './vision-batch';
import { volumePagesOf } from './volume-pages';
import type { ShownPages } from './volume-pages';

export type { PendingAt, PendingChange } from './pending-change';
export type { EntryEdit, PendingCite } from './pending-entry';
export type { ImageOpen, LinkOpen } from './source-open';

// The shown Volume.
export interface VolumeShown {
  id: string;
  label: string;
}

// The answer that a move away from the source with a pending change waits for:
// Discard, or Cancel to continue the edit.
export type LeaveAnswer = 'discard' | 'keep';

// The view of the Scan viewer. It belongs to the Selected person (ADR-0011), so
// the selection of another person closes it. While a change is pending, every
// move away from its Image waits for a save or a discard. These moves are an
// open of another source, a step, a show of another Image or Volume, and a
// close.
export interface Viewer {
  // The open target: a source, or an Image with no source. It is null while the
  // viewer is closed. Each open makes a new object, also for the shown target.
  opened: Readable<LinkOpen | ImageOpen | null>;
  // The open source, or null.
  source: Readable<LinkOpen | null>;
  volume: Readable<VolumeShown | null>;
  image: Readable<number>;
  // The length of the Astia list of the Images of the Volume. It is null until
  // it comes, and after a failure.
  count: Readable<number | null>;
  // The file id of the shown Image, in the Astia list. It is null until the
  // list comes.
  fileIdHere: () => string | null;
  // The citations of the Volume. It is null until they come.
  citations: Readable<VolumeCitation[] | null | 'failed'>;
  // The title of the archive of the Volume, for any type of open. It is null
  // until it is known, and after a failure.
  archive: Readable<string | null>;
  // True when the view is away from the Image of the Link. A Link to only the
  // Volume is valid at all places in it. With no Link, the view is never away.
  away: Readable<boolean>;
  // True when the Sources list of the dock is visible. The panel sets it.
  sourcesInView: Readable<boolean>;
  setSourcesInView: (inView: boolean) => void;
  // True when the pointer is on the menu item that places the Citation of the
  // source. Then the panel marks the source, as it does a shown source.
  placing: Readable<boolean>;
  setPlacing: (on: boolean) => void;
  // Moves to the Link of the source, also when the viewer already shows that
  // source. With no Link, it shows no Volume until a person chooses one.
  // Sources scrolls to it.
  open: (source: LinkOpen) => void;
  // Opens a source of the panel as `open` does: at its Link, else in a search
  // through the Volumes of its parish. Without `reveal`, as Facts opens it,
  // Sources does not scroll to it. The result is false when there is nothing to
  // open, and then nothing opens.
  openSource: (source: Source, options: { reveal: boolean }) => boolean;
  // The open that Sources scrolls to. Each open makes a new one, so a new open
  // of the same source scrolls again. It is null for an open with `reveal:
  // false`, and while the viewer is away from its Link.
  revealing: Readable<LinkOpen | null>;
  // Moves to an Image of a Volume with no source. The people next to the scan
  // show as usual. Only new Citations and Reminders are possible.
  openImage: (at: ImageOpen) => void;
  // Moves to Image `n` of the shown Volume.
  show: (n: number) => void;
  // Moves to the source with a Link before or after, in the order of the panel.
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
  // The chart calls this after the selection of `id`.
  selected: (id: number) => void;
  // Confirms a Match at its Box. It throws ApiError for a refusal.
  confirm: (row: Pick<VolumeCitation, 'citation' | 'link'>) => Promise<void>;
  // Confirms the Match of the source, as the menu of its Box asks.
  confirmSource: () => Promise<void>;
  // The state of the confirm. A refusal stays until the source, the Image or
  // the Box changes.
  confirming: Readable<Confirming | null>;
  // The pages that the Page pins of the Volume put on its Images, and the set
  // by hand of the pages of the shown Image.
  pages: ShownPages;
  setImageWidth: (width: number | null) => void;
  // The estimates on the shown Image that Vision Match would look for, one for
  // each record.
  estimatesHere: Readable<VolumeCitation[]>;
  // Searches for all of them with the vision model (ADR-0029), and removes
  // every Match of that search.
  findAllByVision: (model: ClaudeModel) => Promise<void>;
  undoVisionBatch: () => Promise<void>;
  // The estimates in the shown Volume, by Image, one for each record, and the
  // search for all of them, with its page survey first (ADR-0032).
  estimatesInVolume: Readable<Array<{ image: number; rows: VolumeCitation[] }>>;
  findAllInVolumeByVision: (model: ClaudeModel) => Promise<void>;
  // Its page survey alone, as a test.
  surveyPagesByVision: (model: ClaudeModel) => Promise<void>;
  // The progress of either, then its results and cost. It stays for its Image
  // or Volume while that shows, until a forget.
  visionBatch: Readable<VisionBatch | null>;
  forgetVisionBatch: () => void;
  close: () => void;
  // The unsaved change: a Conversion, a new Entry, or an edit of the Entry of
  // the source.
  pending: Readable<PendingChange | null>;
  // A move away from the source that waits for `answer`.
  leaving: Readable<boolean>;
  // Shows the Volume, without a change to the Link of the source. In the own
  // Volume of the Link, it shows the Image of the Link. With no Link, the first
  // shown Volume opens on its first Image.
  changeVolume: (choice: VolumeChoice) => void;
  // The entry Box on the shown Image: the pending Box, else the Box of the
  // Link.
  boxHere: Readable<Box | null>;
  // True when the shown Box is the pending Box, which a person can adjust.
  boxPending: Readable<boolean>;
  // Puts the entry of the source at the Box on the shown Image, as a pending
  // change.
  setBox: (box: Box) => void;
  // As `setBox`, with the Entry pane of an edited Entry (placeSource). On the
  // own Box of the source, it adjusts the Box as its Entry pane does.
  placeEntry: (box: Box) => void;
  // Puts a new Entry at the Box on the shown Image, as a pending change
  // (entry-start).
  newEntry: (box: Box) => void;
  // Changes the pending Entry. `notNamable` gives the people that cannot be
  // named in it. `setText` sets its text. `setInEntry` names a person in a Role
  // in place of the old person, or adds them for a Book with no Roles.
  // `setPeople` names all people at once. `drop` removes a person.
  entryForm: EntryForm;
  // Starts the edit of the Entry of the source, which the app made. Its people,
  // text and Box become pending, as for a new Entry.
  editEntry: () => void;
  // The Box of the source: its kind, which sets its menu items, and its Entry.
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
  // A Discard of the Box of the Link on the shown Image, which waits for a
  // save. A move away from the Image drops it.
  discarding: Readable<boolean>;
  // Asks for the removal of the Box of the Link on the shown Image.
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
  // Runs `go` now, or after a discard of the pending change. `stay` runs when
  // the user continues the edit.
  leave: (go: () => void, stay?: () => void) => void;
  answer: (answer: LeaveAnswer) => void;
  // The new Astia scan of the shown Volume, before the switch. The viewer asks
  // about it when the Volume shows. It asks again when an Image of it fails, if
  // the first question got no answer.
  rescan: Readable<Rescan | null>;
  // True when the shown Volume has a known new scan and no switch, from a
  // question or from a kept result. Its Images that are not on disk cannot
  // load, and it is read-only.
  oldFilming: Readable<boolean>;
  // Shows the question about the old filming again, as after Not now.
  askAgain: () => void;
  // Gets a call when an Image of the shown Volume failed to load.
  imageFailed: () => Promise<void>;
  // Switches the shown Volume to the new Astia filming. It throws ApiError for
  // a failure. Its Images, citations and the Links reload, and the viewer
  // follows the Link of the source there.
  switchFilming: () => Promise<void>;
  // Stays on the shown filming. The question comes again at the next show of
  // the Volume.
  keepFilming: () => void;
}

// `opening` gets a call at each open, so the Photo viewer can close.
// `treeChanged` gets a call after a saved Entry can have made people or Facts.
// `tree` gives the people and families of the tree, for the names in an Entry.
export type ViewerHooks = Partial<Pick<PendingDeps, 'treeChanged' | 'tree'>> & {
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
  // The Astia viewer address of each Image of the Volume.
  let files: string[] = [];
  const citations = signal<VolumeCitation[] | null | 'failed'>(null);
  const pages = volumePagesOf(api, { volume, image }, loadCitations);
  // The width of the shown Image after its load. It separates the two pages of
  // a spread.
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
  // The move away that waits for an answer, and the action for a continued
  // edit.
  let held: { go: () => void; stay?: () => void } | null = null;
  // The entry location on the shown Image, from the pending change or the Link.
  const boxHere = computed(() => {
    const shown = volume.get();
    if (shown === null) return null;
    const on = { volumeId: shown.id, image: image.get() };
    const change = pending.get();
    if (change !== null) return boxOn(change, on);
    const link = source.get()?.link;
    return link?.precision === 'entry' ? boxOn(link, on) : null;
  });
  const boxPending = computed(
    () => boxHere.get() !== null && pending.get() !== null
  );
  const away = computed(() => {
    const link = source.get()?.link ?? null;
    if (link === null) return false;
    const at = imageOf(link);
    return (
      volume.get()?.id !== link.volumeId || (at !== null && image.get() !== at)
    );
  });

  const reveals = revealingOf(source, away);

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
    treeChanged: told.treeChanged ?? (() => undefined),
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

  // The citations of the Volume, and the pages that its Page pins put on its
  // Images.
  async function loadCitations(volumeId: string) {
    const [rows] = await Promise.all([
      citationsReq.run(
        async (signal) => await api.volumeCitations({ volumeId }, signal)
      ),
      pages.load(volumeId)
    ]);
    if (rows !== undefined) citations.set(rows ?? 'failed');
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

  // No Volume data, as before the first choice.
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

  // Leaves the old view. The viewer keeps no pending change or request of it.
  function moveOff() {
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

  function show(n: number) {
    if (clampImage(n, count.get()) === image.get()) return;
    leave(() => {
      showNow(n);
    });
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

  function editEntry() {
    const box = boxHere.get();
    const entryId = source.get()?.citation.entryId ?? null;
    if (box === null || entryId === null || pending.get() !== null) return;
    changing.editEntry(entryId, box, cited.people.get());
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

  // A waiting move away continues to its target, or stops its wait.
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

  // Runs after the confirm of a Match in the shown Volume.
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
    // The loaded width of the shown Image.
    setImageWidth(width: number | null) {
      imageWidth.set(width);
    },
    estimatesHere: batch.estimates,
    findAllByVision: batch.run,
    estimatesInVolume: batch.inVolume,
    findAllInVolumeByVision: batch.runVolume,
    surveyPagesByVision: batch.runSurvey,
    undoVisionBatch: batch.undo,
    visionBatch: batch.status,
    forgetVisionBatch: batch.forget,
    close,
    pending,
    leaving,
    changeVolume,
    boxHere,
    boxPending,
    setBox: changing.moveBox,
    placeEntry: changing.placeSource,
    newEntry: changing.newEntry,
    entryForm: changing.form,
    editEntry,
    uncite,
    retext,
    entry: cited,
    discarding,
    discard,
    cancel,
    confirmDiscard,
    save,
    leave,
    answer,
    rescan: filming.rescan,
    oldFilming,
    askAgain: filming.askAgain,
    imageFailed,
    switchFilming,
    keepFilming: filming.keep
  };
}
