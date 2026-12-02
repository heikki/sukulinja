// Reads the typed fields of a Fact from the panel into stored values, or gives
// the reason for a refusal.

import { gedcomDate, TYPED_DATE_FORMS, typedDate } from '@/common/dates';
import { factKindLabel, hasType, hasValue } from '@/common/facts';
import type { FactFields } from '@/common/types';

// The stored values of a Fact.
export interface Said {
  date: string | null;
  place: string | null;
  address: string | null;
  value: string | null;
  type: string | null;
}

type Read<T> = { ok: T } | { rejected: string };

function textOf(typed: string) {
  const kept = typed.trim();
  return kept === '' ? null : kept;
}

function kindOf(tag: string) {
  return factKindLabel(tag).toLowerCase();
}

// The stored date. When the typed text is the same as the panel shows, the
// stored date stays. So a date of another calendar, or a span, stays after an
// edit of the place. Else the function reads the typed text.
function dateOf(typed: string, stored: string | null): Read<string | null> {
  const text = typed.trim();
  if (text === '') return { ok: null };
  if (stored !== null && text === gedcomDate(stored)) return { ok: stored };
  const date = typedDate(text);
  return date === null
    ? { rejected: `Write the date like this: ${TYPED_DATE_FORMS}.` }
    : { ok: date };
}

// The type of an Event, which must have a type. The type of any other kind
// stays as stored.
function typeOf(
  tag: string,
  typed: string,
  stored: string | null
): Read<string | null> {
  if (!hasType(tag)) return { ok: stored };
  const type = textOf(typed);
  return type === null
    ? { rejected: `Say what kind of ${kindOf(tag)} it is.` }
    : { ok: type };
}

// The value to store. An attribute must have a value. An event gets the GEDCOM
// "it happened" flag (Y) when it has no date or place, unless it has another
// stored value.
function valueOf(
  tag: string,
  typed: string,
  { date, place }: { date: string | null; place: string | null },
  stored: string | null
): Read<string | null> {
  if (hasValue(tag)) {
    const value = textOf(typed);
    return value === null
      ? { rejected: `Say what the ${kindOf(tag)} is.` }
      : { ok: value };
  }
  if (stored !== null && stored !== 'Y') return { ok: stored };
  return { ok: date === null && place === null ? 'Y' : null };
}

// Reads the fields of a Fact of the kind, with its current stored values (null
// for a new Fact).
export function readFields(
  tag: string,
  fields: FactFields,
  stored: Said | null
): Read<Said> {
  const date = dateOf(fields.date, stored?.date ?? null);
  if ('rejected' in date) return date;
  const type = typeOf(tag, fields.type, stored?.type ?? null);
  if ('rejected' in type) return type;
  const place = textOf(fields.place);
  const at = { date: date.ok, place };
  const value = valueOf(tag, fields.value, at, stored?.value ?? null);
  if ('rejected' in value) return value;
  const address = textOf(fields.address);
  return { ok: { ...at, address, value: value.ok, type: type.ok } };
}
