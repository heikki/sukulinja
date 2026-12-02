// The name of a person as the app writes it: the GEDCOM form, the readable
// form, and the rules for a typed name.

import type { PersonName, Sex } from '@/common/types';

const SEXES = new Set<Sex>(['M', 'F', 'X', 'U']);

// A name as GEDCOM writes it, with the surname between slashes: "Matti
// /Virtanen/", "Matti //", "/Virtanen/".
export function gedcomName(given: string, surname: string) {
  return `${given} /${surname}/`.trim();
}

// A readable name, without the GEDCOM slashes.
export function plainName(fullText: string) {
  return fullText.replaceAll('/', ' ').replaceAll(/\s+/g, ' ').trim();
}

// The reason that a typed name and sex cannot be stored. The result is null
// when they can.
export function refusedName(name: PersonName) {
  if (name.given.trim() === '' && name.surname.trim() === '') {
    return { rejected: 'Write a name.' };
  }
  if (name.given.includes('/') || name.surname.includes('/')) {
    return { rejected: "A name can't have a slash in it." };
  }
  return SEXES.has(name.sex) ? null : { rejected: 'Say their sex.' };
}
