// The start of the Entry pane at a Box (ADR-0026, ADR-0033, ADR-0039). It gives
// the Event from the Entry before it or from the Book of the Volume, and the
// people. For a placed Church-book reference, it also gives the dates and text
// of its record.

import type { InEntry } from '@/client/dataset-api';
import { firstGuess } from '@/common/entry-events';
import type { EntryEvent } from '@/common/entry-events';
import { citingHere } from '@/common/entry-naming';
import { plainRecord } from '@/common/record-text';
import type { Box, CitationRow, VolumeCitation } from '@/common/types';

import { NO_TYPED, recordTyped } from './entry-lines';
import type { TypedFields } from './entry-lines';
import { placingPeople, startingPeople } from './entry-people';
import type { FamilyIndices } from './entry-people';

// The location of the Box: on the shown Image of the Volume (its label), among
// the citations of the Volume.
export interface StartAt {
  volume: string;
  rows: VolumeCitation[];
  image: number;
  box: Box;
}

export interface EntryStart {
  event: EntryEvent | null;
  people: InEntry[];
  // The fields from its record, in the form of the Entry pane.
  fields: TypedFields;
  // The transcription of its record, as the text of the Entry.
  text: string;
}

// The start of a new Entry. It names the people from the Event and the Selected
// person, except the people that already cite the Image.
export function newStart(
  at: StartAt,
  selectedId: number | null,
  ix: FamilyIndices
): EntryStart {
  const event = firstGuess(at.volume, at.rows, at);
  const citing = citingHere(at.rows, at.image);
  const people = startingPeople(event, selectedId, ix, citing);
  return { event, people, fields: NO_TYPED, text: '' };
}

// The start of a placed Church-book reference. It names all people that cite
// its record, in their Roles from the tree. Its own person comes first: the
// Selected person, unless the citations of the Volume list the reference. It
// has the dates of its record, so the pane offers the agreeing Facts of the
// tree. It also has its transcription, as a Conversion saves it.
export function placeStart(
  at: StartAt,
  citation: Pick<CitationRow, 'id' | 'recordKey' | 'record'>,
  selectedId: number | null,
  ix: FamilyIndices
): EntryStart {
  const event = firstGuess(at.volume, at.rows, at);
  const { id, recordKey, record } = citation;
  const own = at.rows.find((r) => r.citation.id === id)?.personId ?? selectedId;
  const citers = [
    ...new Set([
      ...(own === null ? [] : [own]),
      ...at.rows
        .filter((r) => r.citation.recordKey === recordKey)
        .map((r) => r.personId)
    ])
  ];
  const citing = citingHere(at.rows, at.image, { joining: recordKey });
  return {
    event,
    people: placingPeople(event, citers, ix, citing),
    fields: recordTyped(event, record),
    text: record === null ? '' : (plainRecord(record) ?? '')
  };
}
