import type { Signal } from '@lit-labs/signals';

import { ApiError } from '@/client/common/data/dataset-api';
import type {
  DatasetApi,
  EntryPlacing
} from '@/client/common/data/dataset-api';
import type { Selected } from '@/client/common/state/people/selected';
import type { FamilyIndices } from '@/client/common/state/people/tree';
import type { Readable } from '@/client/common/state/store';
import { TREE_CHANGED } from '@/shared/entries/lock';
import type { Box, VolumeCitation } from '@/shared/types';

import { entryForm, isAnew, missingOf } from './form';
import type { PendingChange, PendingCite } from './form';
import { datesRefusal, editedTyped, entryLines, fieldsOf } from './lines';

interface SaveDeps {
  api: DatasetApi;
  selected: Selected;
  fileOf: (n: number) => string | null;
  reload: (volumeId: string) => Promise<void>;
  citations: Readable<VolumeCitation[] | null | 'failed'>;
  tree: () => FamilyIndices;
}

type NewEntry = PendingChange & { kind: 'new' };
type PlacedEntry = PendingChange & { kind: 'place' };

// The people that a person removed are left out.
function namedNew({ people, newcomers }: PendingCite) {
  return newcomers.filter((n) => people.some((p) => p.personId === n.personId));
}
type EditedEntry = PendingChange & { kind: 'edit' };

// The edited Entry for the request of its lines. It is none when the save makes
// a new Entry, because then the lines are for a new Entry.
function editedId(change: PendingChange): { entryId?: number } {
  if (change.kind !== 'edit' || isAnew(change)) return {};
  return { entryId: change.editing.entryId };
}

function refuseDates(cite: PendingCite) {
  const wrong = datesRefusal(cite.event, cite.fields);
  if (wrong !== null) throw new ApiError(wrong);
}

// It names no one, or it has no Event when `needsEvent` is true, or it has a
// date that cannot be read.
function refuse(cite: PendingCite, needsEvent: boolean) {
  const missing = missingOf(cite, needsEvent);
  if (missing !== null) throw new ApiError(missing);
  refuseDates(cite);
}

// Changes the pending Entry (ADR-0026), new or edited, if there is one: its
// text and its people. It also saves it.
export function pendingEntry(
  pending: Signal.State<PendingChange | null>,
  { api, selected, fileOf, reload, citations, tree }: SaveDeps
) {
  const lines = entryLines(api);

  function refresh() {
    const now = pending.get();
    if (now === null) {
      lines.clear();
      return;
    }
    lines.ask({ volumeId: now.volumeId, ...editedId(now), ...now.cite });
  }

  // Asks for the lines again when the pending change starts, because the tree
  // can have changed since the last request.
  function begin() {
    lines.clear();
    refresh();
  }

  // It throws ApiError for a date that cannot be read.
  async function saying(
    volumeId: string,
    cite: PendingCite,
    ids: { entryId?: number } = {}
  ) {
    refuseDates(cite);
    return {
      fields: fieldsOf(cite.event, cite.fields),
      ...(await lines.ticked({ volumeId, ...ids, ...cite }, cite.ticks))
    };
  }

  // The Citations of the new Entry show next to the scan after the citations of
  // the Volume reload. They also show in the sources of the Selected person,
  // when that person is in the Entry. The result is the Citation of the
  // Selected person, else of the first named person. It is null when the viewer
  // moved to another view during the save. The function throws ApiError for a
  // refusal.
  async function save(change: NewEntry) {
    const { volumeId, image: at, box, cite } = change;
    const fileId = fileOf(at);
    if (fileId === null) {
      throw new ApiError("The Image isn't listed yet; try again.");
    }
    refuse(cite, false);
    const text = cite.text.trim();
    const made = await api.citeEntry({
      at: {
        volumeId,
        image: at,
        fileId,
        box,
        event: cite.event,
        text: text === '' ? null : text,
        newcomers: namedNew(cite),
        ...(await saying(volumeId, cite))
      },
      people: cite.people
    });
    const id = selected.id.get();
    await reload(volumeId);
    if (pending.get() !== change) return null;
    pending.set(null);
    return made.find((m) => m.personId === id) ?? made[0] ?? null;
  }

  // The Entry pane of a placed reference, for its Conversion (ADR-0016). The
  // server checks it before the Conversion, so a refusal saves nothing. An
  // empty text keeps the Transcription of the record. The result is null when
  // the pane has no Event. The function throws ApiError for a date that cannot
  // be read.
  async function placing(change: PlacedEntry): Promise<EntryPlacing | null> {
    const { volumeId, cite } = change;
    if (cite.event === null) return null;
    const text = cite.text.trim();
    return {
      event: cite.event,
      people: cite.people,
      ...(text === '' ? {} : { text }),
      newcomers: namedNew(cite),
      ...(await saying(volumeId, cite))
    };
  }

  // `from` is the old location of its Box, when it was on another Image.
  function editing(
    entryId: number,
    box: Box,
    rows: VolumeCitation[],
    from?: { image: number; box: Box }
  ) {
    const was = rows.map((r) => ({
      personId: r.personId,
      role: r.citation.role,
      citationId: r.citation.id
    }));
    const text = rows[0]?.citation.text ?? '';
    const event = rows[0]?.citation.event ?? null;
    const fields = editedTyped(event, rows[0]?.citation.fields ?? null, text);
    const people = was.map(({ personId, role }) => ({ personId, role }));
    return {
      cite: { event, people, text, fields, ticks: {}, newcomers: [] },
      editing: { entryId, event, was, text, ...(from ?? { box }) }
    };
  }

  function movedTo(change: EditedEntry) {
    const { volumeId, image, box, editing } = change;
    const sameImage = editing.image === undefined || editing.image === image;
    if (sameImage && JSON.stringify(box) === JSON.stringify(editing.box)) {
      return {};
    }
    const fileId = fileOf(image);
    if (fileId === null) {
      throw new ApiError("The Image isn't listed yet; try again.");
    }
    return { at: { volumeId, image, fileId, box } };
  }

  // All of it changes, or after a refusal, nothing. The result is the old
  // people that are still in it, by their Citation. The function throws
  // ApiError for a refusal.
  async function saveEdit(change: EditedEntry) {
    const { editing } = change;
    const { cite } = change;
    const { event, people, text } = cite;
    refuse(cite, true);
    if (event === null) return [];
    const said = text.trim();
    const rows = isAnew(change)
      ? await saveAnew(change, said === '' ? null : said)
      : await api.editEntry({
          entryId: editing.entryId,
          edit: {
            ...movedTo(change),
            ...(event === editing.event ? {} : { event }),
            text: said === '' ? null : said,
            people,
            newcomers: namedNew(cite),
            ...(await saying(change.volumeId, cite, {
              entryId: editing.entryId
            }))
          }
        });
    await reload(change.volumeId);
    if (pending.get() === change) pending.set(null);
    const now = new Set(rows.map((r) => r.citation.id));
    return editing.was.map((w) => w.citationId).filter((id) => now.has(id));
  }

  // Saves the edited Entry as a new Entry at its current Box, which removes the
  // old Entry (ADR-0037). The result is the Citations of the new Entry.
  async function saveAnew(change: EditedEntry, text: string | null) {
    const { volumeId, image, box, cite, editing } = change;
    const fileId = fileOf(image);
    if (fileId === null) {
      throw new ApiError("The Image isn't listed yet; try again.");
    }
    const replacing = editing.entryId;
    return await api.citeEntry({
      at: {
        volumeId,
        image,
        fileId,
        box,
        event: cite.event,
        text,
        newcomers: namedNew(cite),
        replacing,
        ...(await saying(volumeId, cite))
      },
      people: cite.people
    });
  }

  const form = entryForm(pending, { lines, tree, citations, refresh });

  // When the server refuses because the tree changed after the list of the
  // lines, the state lists them again for the next save (ADR-0037).
  function relisting<A extends unknown[], T>(
    saving: (...args: A) => Promise<T>
  ) {
    return async (...args: A) => {
      try {
        return await saving(...args);
      } catch (err) {
        if (err instanceof ApiError && err.message === TREE_CHANGED) begin();
        throw err;
      }
    };
  }

  return {
    form,
    save: relisting(save),
    editing,
    saveEdit: relisting(saveEdit),
    placing,
    relisting,
    begin,
    refresh,
    refuse
  };
}
