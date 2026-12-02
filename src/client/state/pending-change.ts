import { signal } from '@lit-labs/signals';

import type { DatasetApi, InEntry } from '@/client/dataset-api';
import type { EntryEvent } from '@/common/entry-events';
import type { Box, CitationRow, VolumeCitation } from '@/common/types';

import { NO_TYPED } from './entry-lines';
import type { TypedFields } from './entry-lines';
import type { FamilyIndices } from './entry-people';
import { newStart, placeStart } from './entry-start';
import type { StartAt } from './entry-start';
import { pendingEntry } from './pending-entry';
import type { EntryEdit, EntryForm, PendingCite } from './pending-entry';
import { placedIn } from './places';
import type { Readable, Selected } from './selected';
import type { ImageOpen, LinkOpen } from './source-open';

// The location of a pending Box: on an Image of a Volume.
export interface PendingAt {
  volumeId: string;
  volume: string;
  image: number;
  box: Box;
}

// An unsaved change in the Scan viewer. There are three kinds:
//
// - 'place': the entry of a Church-book reference is at the Box. Its Conversion
//   makes it an Entry (ADR-0016). Then the pane names its people and fields as
//   for an edit. `named` are its start people: all people that cite the record.
// - 'new': a new Entry at the Box on the shown Image, with a Citation for each
//   named person, with a source or none (ADR-0026).
// - 'edit': the new form of the Entry of the source. Its Box, people and words
//   change in one save (ADR-0026).
export type PendingChange =
  | (PendingAt & {
      kind: 'place';
      cite: PendingCite;
      named: number[];
      recordKey: string;
    })
  | (PendingAt & { kind: 'new'; cite: PendingCite })
  | (PendingAt & { kind: 'edit'; cite: PendingCite; editing: EntryEdit });

// The data that the pending change needs from its viewer.
export interface PendingDeps {
  api: DatasetApi;
  selected: Selected;
  source: Readable<LinkOpen | null>;
  // The location of a new Box: the shown Image of the shown Volume. It is null
  // when no Image shows. It is also null while the Volume is read-only, on a
  // filming that Astia replaced.
  placeable: () => { volumeId: string; volume: string; image: number } | null;
  // The file id of Image `n` of the shown Volume. It is null until the list
  // comes.
  fileOf: (n: number) => string | null;
  // Reads the citations of the Volume again.
  reload: (volumeId: string) => Promise<void>;
  citations: Readable<VolumeCitation[] | null | 'failed'>;
  // Gets a call after a saved Entry can have made people or Facts.
  treeChanged: () => void;
  // The people and families of the tree, for the names in an Entry.
  tree: () => FamilyIndices;
  // Gets a call when a Box is placed. The viewer drops other requests for the
  // Image.
  placing: () => void;
  // Moves the viewer to the Link of the source, or to an Image with no source.
  openLink: (open: LinkOpen) => void;
  openImage: (at: ImageOpen) => void;
  // The written page number at the Box on the shown Image, from its read or
  // counted pages (ADR-0032). It is '' when no page is known.
  pageAt?: (box: Box) => string;
}

export interface Pending {
  change: Readable<PendingChange | null>;
  // A new Entry at the Box, with the start from entry-start.ts.
  newEntry: (box: Box) => void;
  // The entry of the source at the Box on the shown Image. For a source with an
  // Entry, the Entry gets an edit and its Box moves here. For a Church-book
  // reference, the entry is placed, and its Conversion makes it an Entry. Its
  // pane gets the start from entry-start.ts. A Citation from the app with no
  // Entry only moves, as `convert` does. With a pending change, its Box moves
  // here.
  placeSource: (box: Box) => void;
  // The Entry of the source for an edit, from the rows of its Citations, at the
  // Box on the shown Image. `from` is the old location of its Box, when it was
  // on another Image.
  editEntry: (
    entryId: number,
    box: Box,
    rows: VolumeCitation[],
    from?: { image: number; box: Box }
  ) => void;
  // Moves the pending Box. The change keeps its kind.
  moveBox: (box: Box) => void;
  // Changes the people and words of a new or edited Entry.
  form: EntryForm;
  // Removes the pending change.
  drop: () => void;
  // Cancels the change. After a Conversion, the viewer goes back to the Link of
  // the source. Any other change stays on the Image.
  cancel: () => void;
  // Saves the change. It throws ApiError for a refusal. The result is the
  // Citation of a new Entry to open, for the Selected person, else null.
  save: () => Promise<VolumeCitation | null>;
  // Confirms a Match in the Volume: a Conversion at its Box.
  confirm: (
    row: Pick<VolumeCitation, 'citation' | 'link'>,
    volumeId: string
  ) => Promise<void>;
}

// The kind of a pending change, at any location.
type Kind =
  | { kind: 'place'; cite: PendingCite; named: number[]; recordKey: string }
  | { kind: 'new'; cite: PendingCite }
  | { kind: 'edit'; cite: PendingCite; editing: EntryEdit };

function kindOf(change: PendingChange): Kind {
  if (change.kind === 'place') {
    const { cite, named, recordKey } = change;
    return { kind: 'place', cite, named, recordKey };
  }
  if (change.kind === 'new') return { kind: 'new', cite: change.cite };
  return { kind: 'edit', cite: change.cite, editing: change.editing };
}

// The start form of an Entry pane: the Event, the people, and the given fields,
// else empty fields.
function startCite(
  event: EntryEvent | null,
  people: InEntry[],
  fields: TypedFields = NO_TYPED,
  text = ''
): PendingCite {
  return {
    event,
    people,
    text,
    fields,
    ticks: {},
    newcomers: []
  };
}

// True when the Entry pane has no typed fields except maybe its page, no new
// person and no set box. A page alone needs no Event, because it goes on the
// Entry as it is.
function untold(cite: PendingCite) {
  const { page: _page, ...said } = cite.fields;
  return (
    Object.values(said).every((f) => f.trim() === '') &&
    cite.newcomers.length === 0 &&
    Object.keys(cite.ticks).length === 0
  );
}

// True when the Entry pane has the same data as the Entry: its Event, the same
// people in the same Roles, its page and its text, and nothing more.
function sameEntry(cite: PendingCite, made: PendingCite) {
  function roles(people: InEntry[]) {
    return people
      .map((p) => `${p.personId} ${p.role ?? ''}`)
      .sort()
      .join(',');
  }
  return (
    untold(cite) &&
    (cite.event === null || cite.event === made.event) &&
    [made.fields.page, ''].includes(cite.fields.page.trim()) &&
    [made.text.trim(), ''].includes(cite.text.trim()) &&
    roles(cite.people) === roles(made.people)
  );
}

export function pendingChange(deps: PendingDeps): Pending {
  const { selected, source, placeable, fileOf, reload, citations } = deps;
  const change = signal<PendingChange | null>(null);
  const entry = pendingEntry(change, {
    api: deps.api,
    selected,
    fileOf,
    reload,
    citations,
    treeChanged: deps.treeChanged,
    tree: deps.tree
  });

  // The location of a new Box, for the start of its Entry pane.
  function startAt(box: Box): StartAt | null {
    const at = placeable();
    if (at === null) return null;
    const rows = citations.get();
    const listed = Array.isArray(rows) ? rows : [];
    return { volume: at.volume, rows: listed, image: at.image, box };
  }

  // The page from the numbering of the Image, and the start page and text of a
  // placed reference. A person did not type either of them.
  let filled = '';
  let started = { page: '', text: '' };

  // A `moving` Box keeps its lines during the new request, so they do not go
  // away for a moment at the release.
  function place(box: Box, kind: Kind, fresh = false, moving = false) {
    const at = placeable();
    if (at === null) return;
    if (kind.kind === 'place' && source.get() === null) return;
    deps.placing();
    const now = withPage(kind, box, fresh);
    if (fresh) started = { page: now.cite.fields.page, text: now.cite.text };
    change.set({ ...at, box, ...now });
    if (moving) entry.refresh();
    else entry.begin();
  }

  // An Entry pane with no typed page starts from the page of the Image
  // (ADR-0039). A `fresh` pane, for a new Entry or a placed reference, prefers
  // the page of the Image over the page of its record. Only a sure page counts
  // as the page of the Image. A page from the numbering of the Image follows
  // the Box to the other page of a spread.
  function withPage(kind: Kind, box: Box, fresh: boolean): Kind {
    const { fields } = kind.cite;
    if (fresh) filled = '';
    const given = fields.page !== '' && fields.page !== filled;
    if (given && !fresh) return kind;
    const page = deps.pageAt?.(box) ?? '';
    if (page === '') return kind;
    if (started.page === filled) started = { ...started, page };
    filled = page;
    return { ...kind, cite: { ...kind.cite, fields: { ...fields, page } } };
  }

  function moveBox(box: Box) {
    const now = change.get();
    if (now !== null) place(box, kindOf(now), false, true);
  }

  function cancel() {
    const was = change.get();
    if (was === null) return;
    const shown = source.get();
    if (was.kind === 'place' && shown !== null && shown.link !== null) {
      deps.openLink(shown);
    } else {
      change.set(null);
    }
  }

  // The Conversion reloads the citations of the Volume, as a confirm does, and
  // the viewer follows the new Link. The pending Box stays until the citations
  // come. Else the old Box of the Link shows again for a moment. The result is
  // the opened Citation, or null.
  async function saveConversion(was: PendingChange) {
    const shown = source.get();
    if (shown === null) return null;
    const { volumeId, image, box } = was;
    const resolved = await selected.convert(shown.citation.id, {
      volumeId,
      image,
      box
    });
    const link = placedIn(resolved, volumeId);
    if (source.get() !== shown) return null;
    await reload(volumeId);
    if (source.get() !== shown) return null;
    if (link === null) {
      change.set(null);
      return null;
    }
    const citation = reread(shown.citation);
    deps.openLink({ citation, link });
    return citation;
  }

  // Saves the placed entry of the reference. First comes its Conversion, which
  // makes an Entry with all people that cite the record (ADR-0016). Then the
  // Entry gets the data of the Entry pane as an edit, unless the Conversion
  // already made that data. The function refuses an Entry pane that cannot be
  // saved before the Conversion. After a refused edit, the pane stays open on
  // the Entry, and its Box stays saved.
  async function savePlace(was: PendingChange & { kind: 'place' }) {
    const { cite } = was;
    // With no change from its start, it needs no Event, because it saves only
    // the Conversion.
    const asStarted =
      untold(cite) &&
      cite.fields.page.trim() === started.page &&
      cite.text.trim() === started.text.trim() &&
      cite.people.length === was.named.length &&
      cite.people.every((p) => was.named.includes(p.personId));
    if (!asStarted) entry.refuse(cite, true);
    const citation = await saveConversion(was);
    if (citation === null || cite.event === null) return;
    const edit = convertedEdit(was, citation);
    if (edit === null) return;
    change.set(edit);
    entry.begin();
    await saveEdit(edit);
  }

  // The Entry from the Conversion, with the changes of the Entry pane. Start
  // people that a person removed go. Other people from the Conversion stay. Its
  // text is the text of the pane, else of the record. The result is null when
  // there is no Entry, or when the pane has no new data.
  function convertedEdit(
    was: PendingChange & { kind: 'place' },
    citation: CitationRow
  ): (PendingChange & { kind: 'edit' }) | null {
    const { entryId } = citation;
    const rows = citations.get();
    if (entryId === null || !Array.isArray(rows)) return null;
    const inEntry = rows.filter((r) => r.citation.entryId === entryId);
    if (inEntry.length === 0) return null;
    const made = entry.editing(entryId, was.box, inEntry);
    const asked = was.cite.people;
    const brought = made.cite.people.filter(
      (p) =>
        !was.named.includes(p.personId) &&
        !asked.some((a) => a.personId === p.personId)
    );
    const { fields } = was.cite;
    const page =
      fields.page.trim() === '' ? made.cite.fields.page : fields.page;
    const cite = {
      ...was.cite,
      // With no typed page, the Entry keeps the page from the Conversion.
      fields: { ...fields, page },
      people: [...asked, ...brought],
      text: was.cite.text.trim() === '' ? made.cite.text : was.cite.text
    };
    if (sameEntry(cite, made.cite)) return null;
    const { volumeId, volume, image, box } = was;
    return {
      ...{ volumeId, volume, image, box },
      kind: 'edit',
      cite,
      editing: made.editing
    };
  }

  // The Citation from the new read of the citations of the Volume. A Conversion
  // at the entry makes a reference a Citation of its Image (ADR-0016).
  function reread(citation: CitationRow) {
    const rows = citations.get();
    const now = Array.isArray(rows)
      ? rows.find((r) => r.citation.id === citation.id)
      : undefined;
    return now?.citation ?? citation;
  }

  // A confirm is a Conversion at the Box of the Match. It moves its row, and a
  // Page pin moves the rows next to it, so the citations reload. The viewer
  // follows the Link in the Volume only when the Match was of its own
  // reference.
  async function confirm(
    row: Pick<VolumeCitation, 'citation' | 'link'>,
    volumeId: string
  ) {
    const match = row.link;
    if (match.precision !== 'entry') return;
    const resolved = await selected.convert(row.citation.id, {
      volumeId,
      image: match.image,
      box: match.box
    });
    await reload(volumeId);
    const current = source.get();
    const link = placedIn(resolved, volumeId);
    if (current?.citation.id === resolved.citationId && link !== null) {
      deps.openLink({ citation: reread(current.citation), link });
    }
  }

  // After a change of the Entry of the source, the viewer stays on its Citation
  // at the saved Box. When the edit removed the own person of the source, the
  // viewer stays on the Image.
  async function saveEdit(was: PendingChange & { kind: 'edit' }) {
    const shown = source.get();
    const kept = await entry.saveEdit(was);
    if (shown === null || source.get() !== shown) return;
    const { link } = shown;
    const { volumeId, volume, image, box } = was;
    if (kept.includes(shown.citation.id) && link?.precision === 'entry') {
      deps.openLink({ citation: shown.citation, link: { ...link, box } });
      return;
    }
    deps.openImage({ volumeId, volume, image });
  }

  async function save() {
    const was = change.get();
    if (was === null) return null;
    switch (was.kind) {
      case 'place':
        await savePlace(was);
        return null;
      case 'new':
        return await entry.save(was);
      case 'edit':
        await saveEdit(was);
        return null;
    }
  }

  return {
    change,
    newEntry(box) {
      const at = startAt(box);
      if (at === null) return;
      const { event, people } = newStart(at, selected.id.get(), deps.tree());
      place(box, { kind: 'new', cite: startCite(event, people) }, true);
    },
    placeSource(box) {
      const shown = source.get();
      if (shown === null) return;
      if (change.get() !== null) {
        moveBox(box);
        return;
      }
      const { citation, link } = shown;
      const { entryId } = citation;
      const listed = citations.get();
      const rows = Array.isArray(listed)
        ? listed.filter(
            (r) => entryId !== null && r.citation.entryId === entryId
          )
        : [];
      if (entryId !== null && rows.length > 0 && link?.precision === 'entry') {
        const from = { image: link.image, box: link.box };
        const editing = entry.editing(entryId, box, rows, from);
        place(box, { kind: 'edit', ...editing });
      } else if (entryId === null) {
        const at = startAt(box);
        if (at === null) return;
        const tree = deps.tree();
        const start = placeStart(at, citation, selected.id.get(), tree);
        const named = [...new Set(start.people.map((p) => p.personId))];
        const { event, people, fields, text } = start;
        const cite = startCite(event, people, fields, text);
        const { recordKey } = citation;
        place(box, { kind: 'place', cite, named, recordKey }, true);
      }
    },
    editEntry(entryId, box, rows, from) {
      const editing = entry.editing(entryId, box, rows, from);
      place(box, { kind: 'edit', ...editing });
    },
    moveBox,
    form: entry.form,
    drop() {
      change.set(null);
    },
    cancel,
    save,
    confirm
  };
}
