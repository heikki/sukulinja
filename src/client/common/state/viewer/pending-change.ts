import { signal } from '@lit-labs/signals';

import type {
  DatasetApi,
  EntryPlacing,
  InEntry
} from '@/client/common/data/dataset-api';
import type { Selected } from '@/client/common/state/people/selected';
import type { FamilyIndices } from '@/client/common/state/people/tree';
import type { Readable } from '@/client/common/state/store';
import type {
  Box,
  CitationRow,
  EntryEvent,
  VolumeCitation
} from '@/shared/types';

import type {
  EntryEdit,
  EntryForm,
  PendingChange,
  PendingCite
} from './entry/form';
import { NO_TYPED } from './entry/lines';
import type { TypedFields } from './entry/lines';
import { pendingEntry } from './entry/pending';
import { newStart, placeStart } from './entry/start';
import type { StartAt } from './entry/start';
import { placedIn } from './places';
import type { ImageOpen, LinkOpen } from './source-open';

export interface PendingDeps {
  api: DatasetApi;
  selected: Selected;
  source: Readable<LinkOpen | null>;
  // It is null when no Image shows. It is also null while the Volume is
  // read-only, on a filming that Astia replaced.
  placeable: () => { volumeId: string; volume: string; image: number } | null;
  fileOf: (n: number) => string | null;
  reload: (volumeId: string) => Promise<void>;
  citations: Readable<VolumeCitation[] | null | 'failed'>;
  tree: () => FamilyIndices;
  // The viewer drops other requests for the Image.
  placing: () => void;
  openLink: (open: LinkOpen) => void;
  openImage: (at: ImageOpen) => void;
  // The written page number at the Box on the shown Image, from its read or
  // counted pages (ADR-0032). It is '' when no page is known.
  pageAt?: (box: Box) => string;
}

interface Pending {
  change: Readable<PendingChange | null>;
  newEntry: (box: Box) => void;
  // For a source with an Entry, the Entry gets an edit and its Box moves here.
  // For a Church-book reference, the entry is placed, and its Conversion makes
  // it an Entry. Its pane gets the start from entry/start.ts. A Citation from
  // the app with no Entry only moves, as `convert` does. With a pending change,
  // its Box moves here, also with no source.
  placeSource: (box: Box) => void;
  // `from` is the old location of its Box, when it was on another Image.
  editEntry: (
    entryId: number,
    box: Box,
    rows: VolumeCitation[],
    from?: { image: number; box: Box }
  ) => void;
  moveBox: (box: Box) => void;
  form: EntryForm;
  drop: () => void;
  // After a Conversion, the viewer goes back to the Link of the source. Any
  // other change stays on the Image.
  cancel: () => void;
  // Saves the change. It throws ApiError for a refusal. The result is the
  // Citation of a new Entry to open, for the Selected person, else null.
  save: () => Promise<VolumeCitation | null>;
  confirm: (
    row: Pick<VolumeCitation, 'citation' | 'link'>,
    volumeId: string
  ) => Promise<void>;
}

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

export function pendingChange(deps: PendingDeps): Pending {
  const { selected, source, placeable, fileOf, reload, citations } = deps;
  const change = signal<PendingChange | null>(null);
  const entry = pendingEntry(change, {
    api: deps.api,
    selected,
    fileOf,
    reload,
    citations,
    tree: deps.tree
  });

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
  // The page of the edited Entry as it was saved.
  let savedPage = '';

  // A `moving` Box keeps its lines during the new request, so they do not go
  // away for a moment at the release.
  function place(box: Box, kind: Kind, fresh = false, moving = false) {
    const at = placeable();
    if (at === null) return;
    if (kind.kind === 'place' && source.get() === null) return;
    deps.placing();
    const now = withPage(pageOnMove(kind, at.image), box, fresh);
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

  // The Box of an edited Entry that moved to another Image takes the page of
  // that Image, also over a typed page. With no sure page there, the page
  // becomes empty. The old page is almost surely wrong for the new Image. Back
  // on the saved Image, the Entry gets its saved page again. The Volume is
  // always the same, because the pending change stays in the shown Volume.
  function pageOnMove(kind: Kind, image: number): Kind {
    if (kind.kind !== 'edit') return kind;
    const saved = kind.editing.image;
    const was = change.get()?.image ?? saved;
    if (was === undefined || was === image) return kind;
    const page = image === saved ? savedPage : '';
    const fields = { ...kind.cite.fields, page };
    return { ...kind, cite: { ...kind.cite, fields } };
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
  // come. Else the old Box of the Link shows again for a moment. With `entry`,
  // the Entry gets the data of the Entry pane in the same save. When the pane
  // left out the person of the source, the viewer stays on the Image.
  async function saveConversion(
    was: PendingChange & { kind: 'place' },
    entry?: EntryPlacing
  ) {
    const shown = source.get();
    if (shown === null) return;
    const { volumeId, volume, image, box } = was;
    const id = shown.citation.id;
    const resolved = await selected.convert(
      id,
      { volumeId, image, box },
      entry
    );
    const link = placedIn(resolved, volumeId);
    if (source.get() !== shown) return;
    await reload(volumeId);
    if (source.get() !== shown) return;
    const rows = citations.get();
    const citation = Array.isArray(rows)
      ? rows.find((r) => r.citation.id === id)?.citation
      : shown.citation;
    if (citation === undefined) {
      change.set(null);
      deps.openImage({ volumeId, volume, image });
    } else if (link === null) {
      change.set(null);
    } else {
      deps.openLink({ citation, link });
    }
  }

  // Saves the placed entry of the reference in one save. Its Conversion makes
  // an Entry with all people that cite the record (ADR-0016). The same save
  // sets the data of the Entry pane. The server refuses all of it or nothing
  // (ADR-0026). A pane as it started needs no Event. Without an Event, the
  // save is only the Conversion.
  async function savePlace(was: PendingChange & { kind: 'place' }) {
    const { cite } = was;
    const asStarted =
      untold(cite) &&
      cite.fields.page.trim() === started.page &&
      cite.text.trim() === started.text.trim() &&
      cite.people.length === was.named.length &&
      cite.people.every((p) => was.named.includes(p.personId));
    if (cite.event !== null || !asStarted) entry.refuse(cite, true);
    await saveConversion(was, (await entry.placing(was)) ?? undefined);
  }

  // The Citation from the new read of the citations of the Volume. A Conversion
  // at the entry makes a reference a Citation of its Image (ADR-0016).
  function reread(citation: CitationRow) {
    return rowOf(citation.id)?.citation ?? citation;
  }

  function rowOf(citationId: number) {
    const rows = citations.get();
    return Array.isArray(rows)
      ? rows.find((r) => r.citation.id === citationId)
      : undefined;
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
  // at the saved Box. The new read of the citations gives the saved Link, also
  // on another Image. When the edit removed the own person of the source, the
  // viewer stays on the Image.
  async function saveEdit(was: PendingChange & { kind: 'edit' }) {
    const shown = source.get();
    const kept = await entry.saveEdit(was);
    if (shown === null || source.get() !== shown) return;
    const { link } = shown;
    const { volumeId, volume, image, box } = was;
    if (kept.includes(shown.citation.id) && link?.precision === 'entry') {
      const saved = rowOf(shown.citation.id);
      deps.openLink(
        saved?.link.precision === 'entry'
          ? { citation: saved.citation, link: saved.link }
          : { citation: shown.citation, link: { ...link, image, box } }
      );
      return;
    }
    deps.openImage({ volumeId, volume, image });
  }

  async function save() {
    const was = change.get();
    if (was === null) return null;
    switch (was.kind) {
      case 'place':
        await entry.relisting(savePlace)(was);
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
      if (change.get() !== null) {
        moveBox(box);
        return;
      }
      const shown = source.get();
      if (shown === null) return;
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
        savedPage = editing.cite.fields.page;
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
      savedPage = editing.cite.fields.page;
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
