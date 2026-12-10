import type { MenuItem } from '@/client/common/components/context-menu';
import { busy } from '@/client/common/state';
import type { PhotoViewer } from '@/client/common/state';

// The items of a right-click on the Photo.
//
// - With a pending Tag, on its Box: only its discard.
// - With any other busy mode: none. A new version (ADR-0048) has its actions
//   in its bar. A removal or a delete has its actions in its ask.
// - With nothing pending, on the Box of a person (`onBox`, their id): the edit
//   or delete of their Tag, as the Box of a Citation offers. Also the use as
//   their portrait, unless it is already (`portrait`).
// - At any other place: a new Tag after the Photo shows (`canTag`). Then a
//   related person with no Box (ADR-0046), the title and description of the
//   Photo (ADR-0045) and its Origin (ADR-0044). Then a new version of the
//   Photo (ADR-0048), a Reminder on the Photo, and the delete of the Photo.
//   These last six show also when the Photo could not show.
export function photoItems(
  viewer: PhotoViewer,
  where: {
    onPending: boolean;
    onBox: number | null;
    portrait: boolean;
    canTag: boolean;
  },
  open: {
    tag: () => void;
    relate: () => void;
    details: () => void;
    replace: () => void;
    remind: () => void;
  }
): MenuItem[] {
  const mode = viewer.mode.get();
  if (mode?.kind === 'tagging') {
    return where.onPending
      ? [{ label: 'Discard changes', run: viewer.cancel }]
      : [];
  }
  if (busy(mode)) return [];
  const { onBox } = where;
  if (onBox !== null) {
    const portrait: MenuItem[] = where.portrait
      ? []
      : [
          {
            label: 'Use as portrait',
            run: () => {
              void viewer.choosePortrait(onBox);
            }
          }
        ];
    return [
      ...portrait,
      {
        label: 'Edit',
        run: () => {
          viewer.edit(onBox);
        }
      },
      {
        label: 'Delete',
        run: () => {
          viewer.untag(onBox);
        }
      }
    ];
  }
  const tag: MenuItem[] = where.canTag
    ? [{ label: 'Tag someone here…', run: open.tag }]
    : [];
  return [
    ...tag,
    { label: 'Add related person…', run: open.relate },
    { label: 'Details…', run: open.details },
    { label: 'Replace with new version…', run: open.replace },
    { label: 'Add reminder…', run: open.remind },
    { label: 'Delete photo', run: viewer.askDelete }
  ];
}
