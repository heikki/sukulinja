// How the Entry pane starts at a Box (ADR-0026, ADR-0033, ADR-0039): the
// Event the Entry before it or the Volume's Book suggests, whom it names,
// and for a Church-book reference placed, its record's dates and text.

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

// Where the Box is: on the Image shown of the Volume (its label), among
// the Volume's citations.
export interface StartAt {
  volume: string;
  rows: VolumeCitation[];
  image: number;
  box: Box;
}

export interface EntryStart {
  event: EntryEvent | null;
  people: InEntry[];
  // What its record says of it, typed as the Entry pane types it.
  fields: TypedFields;
  // Its record's transcription, as the Entry will say it.
  text: string;
}

function guess({ volume, rows, image, box }: StartAt) {
  return firstGuess(volume, rows, { image, box });
}

// A new Entry's: naming whom the Event and the Selected person suggest,
// but those citing the Image already.
export function newStart(
  at: StartAt,
  selectedId: number | null,
  ix: FamilyIndices
): EntryStart {
  const event = guess(at);
  const citing = citingHere(at.rows, at.image);
  const people = startingPeople(event, selectedId, ix, citing);
  return { event, people, fields: NO_TYPED, text: '' };
}

// A Church-book reference's, its entry placed: naming everyone citing its
// record in the Roles the tree gives them, its own person first (the
// Selected person, unless the Volume's citations list it), with its
// record's dates, so the tree's Facts that agree are offered as theirs,
// and its transcription, as converting it saves it.
export function placeStart(
  at: StartAt,
  citation: Pick<CitationRow, 'id' | 'recordKey' | 'record'>,
  selectedId: number | null,
  ix: FamilyIndices
): EntryStart {
  const event = guess(at);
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
