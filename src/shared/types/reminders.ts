// The target is a person, a Citation of a person, or an Image of a Volume. A
// Citation has its source and its reference. An Image has the file that it had
// when the item was made. `stale` is true when the filming of the Volume
// changed after that.
export type On =
  | { kind: 'person'; personId: number }
  | {
      kind: 'citation';
      personId: number;
      citationId: number;
      source: string | null;
      reference: string | null;
    }
  | {
      kind: 'image';
      volumeId: string;
      volume: string;
      image: number;
      fileId: string;
      stale: boolean;
      personId: number | null;
    };

// `on` is its target, or null for no target. `done` is the time when a person
// marked it done. It is null while the Reminder is open. Both times are ISO
// 8601.
export interface Reminder {
  id: number;
  text: string;
  on: ReminderOn | null;
  created: string;
  done: string | null;
}

// An Image can also have a person. A Photo has no person. `title` is the title
// of the Photo, or null when it has none.
export type ReminderOn =
  | Exclude<On, { kind: 'citation' }>
  | { kind: 'photo'; personId: null; photoId: number; title: string | null };

// Null gives it no target.
export type ReminderTarget =
  Exclude<OnTarget, { citationId: number }> | { photoId: number };

export type OnTarget =
  | { personId: number }
  | { citationId: number }
  | {
      volumeId: string;
      volume: string;
      image: number;
      fileId: string;
      personId?: number;
    };
