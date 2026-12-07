// The Timeline of the Photos (ADR-0047): one order of all Photos of a dataset.
// `media.timeline` holds the place of each Photo, from 0. A write gives the
// whole order again, so the numbers stay 0, 1, 2 and so on. A file that is not
// a picture is not a Photo, so it has no part in the order.

import type { Database } from 'bun:sqlite';

import { canMove, placeByDate } from '@/shared/timeline';
import type { OnTimeline } from '@/shared/timeline';

// A failed move: 404 for a missing Photo.
export interface MoveRefused {
  refused: string;
  missing: boolean;
}

export function openTimeline(db: Database) {
  const all = db.prepare<OnTimeline, []>(
    `SELECT id, date_text AS date FROM media
     WHERE format LIKE 'image/%'
     ORDER BY timeline, id`
  );
  const set = db.prepare<null, [number, number]>(
    'UPDATE media SET timeline = ? WHERE id = ?'
  );

  function write(ids: number[]) {
    ids.forEach((id, n) => {
      set.run(n, id);
    });
  }

  return {
    // Each Photo in the order of the Timeline, with its date.
    order(): OnTimeline[] {
      return all.all();
    },

    write,

    // Puts the Photo where its date allows. The caller stores the date first.
    placeByDate(photoId: number) {
      const order = all.all();
      const date = order.find((o) => o.id === photoId)?.date ?? null;
      write(placeByDate(order, photoId, date));
    },

    // Moves the Photo before the other Photo, or to the end for null. A dated
    // Photo cannot go past a Photo with a date that does not overlap its date.
    move(photoId: number, before: number | null): MoveRefused | null {
      const order = all.all();
      if (!order.some((o) => o.id === photoId)) {
        return { refused: 'That photo no longer exists.', missing: true };
      }
      const others = order.filter((o) => o.id !== photoId);
      const to =
        before === null
          ? others.length
          : others.findIndex((o) => o.id === before);
      if (to < 0) {
        return { refused: 'That photo no longer exists.', missing: true };
      }
      if (!canMove(order, photoId, to)) {
        return {
          refused: 'The date of the photo does not allow that place.',
          missing: false
        };
      }
      const ids = others.map((o) => o.id);
      ids.splice(to, 0, photoId);
      db.transaction(() => {
        write(ids);
      })();
      return null;
    }
  };
}

export type Timeline = ReturnType<typeof openTimeline>;
