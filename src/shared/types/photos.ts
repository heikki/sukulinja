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
export interface PhotoRow {
  id: number;
  path: string;
  people: PhotoPerson[];
  origin: string | null;
  title: string | null;
  description: string | null;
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
