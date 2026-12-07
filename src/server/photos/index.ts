// The Photos of a dataset, which a person adds and deletes in the app, and
// their Tags (ADR-0017).

export { openPhotoFiles } from './files';
export type { PhotoFiles } from './files';
export { createPhotos } from './photos';
export type { Photos } from './photos';
export { LINK_FIELDS, photoName, photoRecords } from './records';
export type { LinkFields, PhotoMedia, PhotoRecords } from './records';
export { openOrigins } from './origins';
export type { Origins } from './origins';
export { openTags } from './tags';
export type { PhotoTexts, Titles } from './titles';
export { openTitles } from './titles';
export type { Tags } from './tags';
export { photoOperations, routeAddPhoto } from './operations';
export { FOREVER, removeThumbnail, thumbnail, warmThumbnails } from './thumbs';
