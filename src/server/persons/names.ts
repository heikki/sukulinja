import type { PersonName } from '@/shared/types';

export const SEXES = new Set<string>(['M', 'F', 'X', 'U']);

// A name as GEDCOM writes it, with the surname between slashes: "Matti
// /Virtanen/", "Matti //", "/Virtanen/".
export function gedcomName(given: string, surname: string) {
  return `${given} /${surname}/`.trim();
}

export function plainName(fullText: string) {
  return fullText.replaceAll('/', ' ').replaceAll(/\s+/g, ' ').trim();
}

export function refusedName(name: PersonName) {
  if (name.given.trim() === '' && name.surname.trim() === '') {
    return { rejected: 'Write a name.' };
  }
  if (name.given.includes('/') || name.surname.includes('/')) {
    return { rejected: "A name can't have a slash in it." };
  }
  return SEXES.has(name.sex) ? null : { rejected: 'Say their sex.' };
}
