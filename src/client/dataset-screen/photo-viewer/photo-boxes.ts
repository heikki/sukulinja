import type { StageBox } from '@/client/common/components/box-stage/boxes';
import { newBox } from '@/client/common/components/box-stage/geometry';
import type { Point, Viewport } from '@/client/common/ui/pan-zoom';
import type { Box, PhotoPerson } from '@/shared/types';

// The Boxes over the Photo: a Box around each marked person, from the import or
// a Tag, with their id as key. The Box of the Selected person is highlighted. A
// person with a Tag that waits for its removal shows faint. A person with a
// pending new Tag has no Box, because the pending Box replaces it.
export function photoBoxes(
  people: PhotoPerson[],
  selectedId: number | null,
  editing: { pending: number | null; removing: number | null } = {
    pending: null,
    removing: null
  }
): StageBox[] {
  return people.flatMap(({ personId, box }) => {
    if (box === null || personId === editing.pending) return [];
    const removing = personId === editing.removing;
    return [
      {
        key: String(personId),
        box,
        marked: personId === selectedId || removing,
        ...(removing ? { faint: true } : {})
      }
    ];
  });
}

// The size of a face on a Photo with no other Boxes: this part of its shorter
// side, in each direction.
const FACE = 0.15;

// The Box of a new Tag with its centre at `at`, in pixels of the Photo of
// `size`. It has the size of the other Boxes on the Photo. Else it is a square
// with the size of a face.
export function newTagBox(at: Point, others: Box[], size: Viewport) {
  const side = FACE * Math.min(size.width, size.height);
  return newBox(at, others, size, {
    width: side / size.width,
    height: side / size.height
  });
}

// An edit changes it, and does not make a new Tag.
export function boxedOn(people: PhotoPerson[]) {
  return new Set(people.filter((p) => p.box !== null).map((p) => p.personId));
}

// True when the two Boxes overlap from top to bottom by at least half of the
// lower Box height.
function sameRow(a: Box, b: Box) {
  const overlap =
    Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top);
  return overlap >= Math.min(a.height, b.height) / 2;
}

// The people with a Box in the order that a caption reads them: the top row
// first, and each row from left to right. A Box joins the last row when it is
// in the same row as a Box of that row. Else it starts a new row.
export function readingOrder(people: PhotoPerson[]) {
  const boxed = people
    .filter((p): p is PhotoPerson & { box: Box } => p.box !== null)
    .sort((a, b) => a.box.top - b.box.top);
  const rows: Array<typeof boxed> = [];
  for (const person of boxed) {
    const row = rows.at(-1);
    if (row?.some((other) => sameRow(other.box, person.box)) === true) {
      row.push(person);
    } else {
      rows.push([person]);
    }
  }
  return rows.flatMap((row) => row.sort((a, b) => a.box.left - b.box.left));
}
