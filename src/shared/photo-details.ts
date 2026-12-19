// The details of a Photo that the person types as text: its title and
// description (ADR-0045), and its date and place (ADR-0047). The date has the
// GEDCOM form, for example "ABT 1937". The Origin is not here, because it is a
// source (ADR-0044). The lists of these details use PHOTO_DETAILS. A new
// detail also needs its column in the UPDATE of server/photos/titles.ts.
export const PHOTO_DETAILS = ['title', 'description', 'date', 'place'] as const;

export type PhotoDetail = (typeof PHOTO_DETAILS)[number];

export type PhotoDetails = Record<PhotoDetail, string | null>;

export const NO_DETAILS: PhotoDetails = {
  title: null,
  description: null,
  date: null,
  place: null
};

// This gives only the details of a row that also has other fields.
export function detailsOf(row: PhotoDetails): PhotoDetails {
  const { title, description, date, place } = row;
  return { title, description, date, place };
}

export function sameDetails(a: PhotoDetails, b: PhotoDetails) {
  return PHOTO_DETAILS.every((k) => a[k] === b[k]);
}
