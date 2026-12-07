import type { Box } from './images';

// A face rectangle in the source photo, in pixels of the original image. The
// avatar shows only this area, not the whole image.
export interface PhotoCrop {
  top: number;
  left: number;
  width: number;
  height: number;
}

// A Photo of the person: one picture in the dataset, with its stored path.
// `people` lists the people that the Photo links to, in the order of linking.
// The Box of a person is the location that the Tag of the person gives on the
// Photo (ADR-0020). The Box is null when the link has no Tag. `origin` is the
// title of the source that the Photo came from, or null (ADR-0044). `title`
// and `description` are the texts of the Photo itself, or null (ADR-0045).
// `date` is the date of the Photo in the GEDCOM form, and `place` is its place,
// or null (ADR-0047).
export interface PhotoRow {
  id: number;
  path: string;
  people: PhotoPerson[];
  origin: string | null;
  title: string | null;
  description: string | null;
  date: string | null;
  place: string | null;
}

// The details of a Photo as the person types them in its form. `date` has the
// form that the app shows, for example "n. 1937". An empty date means no date.
// `origin` is the title of the Origin.
export interface TypedPhotoDetails {
  title: string | null;
  description: string | null;
  date: string;
  place: string | null;
  origin: string | null;
}

export interface PhotoPerson {
  personId: number;
  box: Box | null;
}

// `already` is true when the dataset had the same file before.
export interface AddedPhoto {
  photo: PhotoRow;
  already: boolean;
}
