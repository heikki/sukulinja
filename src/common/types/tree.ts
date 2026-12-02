import type { CitationRow } from './citations';
import type { FactRow } from './facts';
import type { PhotoCrop, PhotoRow } from './photos';

export interface PersonRow {
  id: number;
  given: string | null;
  surname: string | null;
  sex: string | null;
  birth_year: number | null;
  death_year: number | null;
  // The BIRT and DEAT dates as the file records them, for example "BET 1867 AND
  // 1879".
  birth_date: string | null;
  death_date: string | null;
  // True when the file records a death, burial or cremation, with or without a
  // date ("DEAT Y").
  died: boolean;
  photo_path: string | null;
  crop: PhotoCrop | null;
}

export interface FamilyRow {
  id: number;
  husband_id: number | null;
  wife_id: number | null;
  child_ids: number[];
}

export interface PersonDetails {
  id: number;
  name: string | null;
  sex: string | null;
  facts: FactRow[];
  // The Facts of a marriage go to these families.
  marriages: Marriage[];
  citations: CitationRow[];
  photos: PhotoRow[];
}

export interface Marriage {
  familyId: number;
  spouse: string | null;
}

export type Relation = 'father' | 'mother' | 'spouse' | 'child' | 'sibling';

// The sex of a person, as GEDCOM 7 gives it: male, female, other, unknown.
export type Sex = 'M' | 'F' | 'X' | 'U';

export type RelativeWho = PersonName | { personId: number };

// An empty string means no name.
export interface PersonName {
  given: string;
  surname: string;
  sex: Sex;
}

// A relative to put in place for a person. A child goes into the family
// `familyId`. This is one of the families where the person is a spouse, when
// the person has more than one. Otherwise the value is null. The value 'new'
// makes a new family with only the person.
export interface NewRelative {
  relation: Relation;
  who: RelativeWho;
  familyId: number | null | 'new';
}
