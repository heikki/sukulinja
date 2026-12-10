import type { PhotoDetail } from '@/shared/photo-details';

import type { EntryEvent } from './entries';
import type { On } from './reminders';
import type { Relation } from './tree';

// The action of a Change, as the app recorded it at that time.
//
// - 'convert': a Conversion at the entry. Changes from before ADR-0040 can be
//   at the Image or only at the Volume. `confirmed` is true when the Conversion
//   confirmed a Match. `moved` is true when a Citation of an Image moved to
//   another entry. Newer Changes record that as 'move'. `pagePin` is the cited
//   page that it pinned.
// - 'discard': a Discard.
// - 'cite' and 'uncite': a Citation made in the Scan viewer, or deleted.
//   'uncite' gives what the Citation cited.
// - 'import': the import that made the dataset.
// - 'switch-filming': a Volume switched to the new Astia filming. It gives the
//   Image counts and the number of pins that it left out.
export type ChangeWhat =
  | {
      kind: 'convert';
      at: 'entry' | 'image' | 'volume';
      volume: string;
      image: number | null;
      confirmed: boolean;
      moved: boolean;
      citations: number;
      pagePin: number | null;
    }
  | { kind: 'discard'; volume: string; image: number }
  | { kind: 'cite'; volume: string; image: number }
  | { kind: 'uncite'; cited: string | null }
  // A sync made the Citations of the person the same as in another dataset.
  // It counts the new, the changed and the removed Citations.
  | {
      kind: 'citations';
      from: string;
      added: number;
      changed: number;
      removed: number;
    }
  | { kind: 'transcribe'; volume: string; image: number; text: string | null }
  | { kind: 'move'; volume: string; image: number }
  // `from` and `to` are GEDCOM citation ROLE values, or null for no Role.
  | {
      kind: 'role';
      volume: string;
      image: number;
      from: string | null;
      to: string | null;
    }
  // Null means no Event.
  | {
      kind: 'event';
      volume: string;
      image: number;
      from: EntryEvent | null;
      to: EntryEvent;
    }
  | { kind: 'retext'; cited: string | null; text: string | null }
  | { kind: 'tag'; photo: string; moved: boolean }
  | { kind: 'untag'; photo: string }
  | { kind: 'relate'; photo: string }
  | { kind: 'unrelate'; photo: string }
  | { kind: 'portrait'; photo: string }
  // The Change names the file. A delete also gives the number of people on the
  // Photo. 'origin', 'title', 'description', 'date' and 'place' give the text
  // before and after, null for none. A date has the GEDCOM form. An add gives the Origin that the add gave the Photo, if any
  // (combine.ts).
  | { kind: 'photo'; did: 'add'; photo: string; origin?: string }
  | { kind: 'photo'; did: 'delete'; photo: string; people: number }
  // A new version of the Photo (ADR-0048). `photo` names the new file, and
  // `was` names the old file.
  | { kind: 'photo'; did: 'replace'; photo: string; was: string }
  | {
      kind: 'photo';
      did: 'origin' | PhotoDetail;
      photo: string;
      was: string | null;
      now: string | null;
    }
  // The Change gives its tag and its words before and after (factWords). Null
  // means no Fact.
  | {
      kind: 'fact';
      did: 'add' | 'edit' | 'delete';
      tag: string;
      was: string | null;
      now: string | null;
    }
  // The Change gives the tag of the Fact of the note, or null for a note of
  // the person. `was` and `now` are the start of its text (noteWords). Null
  // means no note.
  | {
      kind: 'note';
      did: 'add' | 'edit' | 'delete';
      tag: string | null;
      was: string | null;
      now: string | null;
    }
  // The Change gives the tag and the words of the Fact at that time
  // (factWords).
  | {
      kind: 'support';
      did: 'add' | 'remove';
      tag: string;
      fact: string | null;
    }
  // `of` names the other people with their names at that time.
  //
  // - 'add': a new person was added as a relative. 'link': a person already in
  //   the tree was linked.
  // - 'unlink': a person was removed from a family as a child, or as a parent
  //   ('spouse').
  // - 'move': a person moved to another family, as a child or a parent.
  | {
      kind: 'person';
      did: 'add' | 'link' | 'unlink' | 'move';
      relation: Relation;
      of: string;
    }
  // The Change gives the words before and after: "Matti Virtanen, male".
  | { kind: 'person'; did: 'edit'; was: string; now: string }
  | { kind: 'person'; did: 'delete' }
  | { kind: 'import'; file: string }
  // A new dataset. It started with its first person, and the Change is on that
  // person. Or it copied the people of another dataset, and the Change is on no
  // person.
  | { kind: 'new-dataset'; copied?: { from: string; people: number } }
  // A script moved the address of some Facts into their place (ADR-0023).
  // MyHeritage wrote residences with only an address. The script is now
  // removed.
  | { kind: 'addresses-to-places'; facts: number }
  // A script wrote the places of some Facts in one form (ADR-0024). For
  // example, it removed "Suomi" or the province. The script is now removed.
  | { kind: 'places-tidied'; facts: number }
  | {
      kind: 'switch-filming';
      volume: string;
      from: number;
      to: number;
      stale: number;
    };

// A Photo also gives the tagged or untagged person. A Change on the Photo
// alone, such as its Origin, gives null for the person.
export type ChangeOn =
  On | { kind: 'photo'; personId: number | null; photoId: number };

// `at` is the time (ISO 8601). `on` is null when the Change had no target, or
// the target is gone. `who` gives the name that its person had then. `via` is
// 'assistant' for a Change through the assistant, and null for a Change by
// hand.
export interface Change {
  id: number;
  at: string;
  what: ChangeWhat;
  on: ChangeOn | null;
  who: string | null;
  via: ChangeVia | null;
}

export type ChangeVia = 'assistant';

export interface ReminderChange {
  text?: string;
  done?: boolean;
}
