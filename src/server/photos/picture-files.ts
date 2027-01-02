// This module tells if a file from a person is a picture, and if the dataset has
// it. The content of a file gives its identity, so
// the name and the extension do not matter. The add of a Photo and the new
// version of a Photo (ADR-0048) both ask here.

import type { Database } from 'bun:sqlite';
import { extname } from 'node:path';

import {
  contentOf,
  mediaFileName,
  storeMediaFile,
  writeIfMissing
} from '@/server/common/database/media-files';
import { formatOfPath } from '@/server/gedcom/media-refs';
import { PICTURE_TYPES } from '@/shared/picture-types';

// A failed write of a Photo: 404 for missing data, else 400.
export interface PhotoRefused {
  refused: string;
  missing: boolean;
}

// A file gives a refusal, the id of the media with the same content, or a new
// picture.
type PictureFile =
  PhotoRefused | { mediaId: number } | { path: string; format: string };

const PICTURES = new Set(Object.values(PICTURE_TYPES));

// The format of a file that can be a Photo, or the refusal of another file.
// `name` is the name for the person.
function pictureFormat(path: string, name: string): string | PhotoRefused {
  const format = formatOfPath(path);
  return format !== null && PICTURES.has(format)
    ? format
    : { refused: `${name} isn't a picture`, missing: false };
}

export function openPictureFiles(db: Database, mediaDir: string) {
  const sameContent = db.prepare<{ id: number; file_path: string }, [string]>(
    "SELECT id, file_path FROM media WHERE file_path LIKE ? || '.%'"
  );

  // The media row with the content of this stored file, or null.
  function known(path: string) {
    return sameContent.get(contentOf(path));
  }

  return {
    // Stores a new picture. When the dataset has the content, it only brings back
    // a lost file.
    async take(name: string, bytes: Uint8Array): Promise<PictureFile> {
      const format = pictureFormat(name, name);
      if (typeof format !== 'string') return format;
      const ext = extname(name);
      const had = known(mediaFileName(bytes, ext));
      if (had !== null) {
        await writeIfMissing(had.file_path, bytes, mediaDir);
        return { mediaId: had.id };
      }
      return { path: await storeMediaFile(bytes, ext, mediaDir), format };
    },

    // The same answer for a picture that `take` stored before.
    stored(path: string, name: string): PictureFile {
      // The file is in the media folder, never at a path to another place.
      if (path.includes('/') || path.includes('\\') || path.startsWith('.')) {
        return { refused: 'file not found', missing: true };
      }
      const format = pictureFormat(path, name);
      if (typeof format !== 'string') return format;
      const had = known(path);
      return had === null ? { path, format } : { mediaId: had.id };
    }
  };
}
