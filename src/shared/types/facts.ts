// A marriage fact also gives the spouse.
export interface FactRow {
  id: number;
  familyId: number | null;
  tag: string;
  // The kind of an EVEN or a FACT, in words ("Muutto").
  type: string | null;
  date: string | null;
  place: string | null;
  // The GEDCOM ADDR: a mailing address (ADR-0023).
  address: string | null;
  value: string | null;
  spouse: string | null;
}

// The date has the Finnish form (typedDate). `value` is the value of an
// attribute, and `type` is the type of an Event. An empty string means no
// value.
export interface FactFields {
  date: string;
  place: string;
  // A mailing address (the GEDCOM ADDR, ADR-0023).
  address: string;
  value: string;
  type: string;
}

// A family fact, such as a marriage fact, goes to one of the families of the
// person.
export interface NewFact extends FactFields {
  tag: string;
  familyId: number | null;
}
