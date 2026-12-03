// What an edit changes in an Entry (ADR-0026): its location, and its people
// person by person. Also the edit that sets the Entry of a Conversion to the
// data of its Entry pane.

import type { EntryAt, EntryEdit, EntryPlacing } from '@/common/operations';
import type { InEntry } from '@/common/types';

import type { EntryCitation, StoredEntry } from './storage';

export function sameAt(a: EntryAt, b: StoredEntry) {
  return (
    a.volumeId === b.volumeId &&
    a.image === b.image &&
    a.fileId === b.fileId &&
    a.box.left === b.box.left &&
    a.box.top === b.box.top &&
    a.box.width === b.box.width &&
    a.box.height === b.box.height
  );
}

// True when the edit changes the people of the Entry or their Roles. This is a
// change of the people, the Event, or the Image of the Box. Only then does the
// save check the names again. Thus an older Entry can keep its text as it is.
export function renames(edit: EntryEdit, moved: boolean) {
  return edit.people !== undefined || edit.event !== undefined || moved;
}

// Compares the people of the Entry with the people that it must name, person
// by person.
export function diffed(was: EntryCitation[], people: InEntry[]) {
  return {
    added: people.filter((p) => !was.some((w) => w.personId === p.personId)),
    gone: was.filter((w) => !people.some((p) => p.personId === w.personId)),
    retyped: was.flatMap((w) => {
      const now = people.find((p) => p.personId === w.personId);
      return now === undefined || now.role === w.role ? [] : [{ w, now }];
    })
  };
}

// The edit of the Entry that a Conversion made, to the data of the Entry pane
// (ADR-0016). `joining` gives the people that cite the converted record. The
// pane already gave the Event and the Roles. The people that the pane leaves
// out lose their Citations. The people of an Entry that the Conversion joined
// stay. With no typed page, the Entry keeps the page of the reference.
export function placedEdit(
  placing: EntryPlacing,
  entry: StoredEntry & { was: EntryCitation[] },
  joining: { people: number[] }
): EntryEdit {
  const { people, text, fields, ticked, newcomers } = placing;
  const brought = entry.was
    .filter(
      (c) =>
        !joining.people.includes(c.personId) &&
        !people.some((p) => p.personId === c.personId)
    )
    .map((c) => ({ personId: c.personId, role: c.role }));
  const page = fields?.page ?? entry.fields.page;
  return {
    people: [...people, ...brought],
    ...(text === undefined ? {} : { text }),
    ...(fields === undefined ? {} : { fields: { ...fields, page } }),
    ...(ticked === undefined ? {} : { ticked }),
    ...(newcomers === undefined ? {} : { newcomers })
  };
}
