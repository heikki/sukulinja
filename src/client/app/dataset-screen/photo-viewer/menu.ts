import type { MenuItem } from '@/client/shared/components/context-menu';
import type { PhotoViewer } from '@/client/shared/state';

// The items of a right-click on the Photo.
//
// - With a pending Tag, on its Box: only its discard.
// - With nothing pending, on the Box of a person (`onBox`, their id): the edit
//   or delete of their Tag, as the Box of a Citation offers. Also the use as
//   their portrait, unless it is already (`portrait`).
// - At any other place: a new Tag after the Photo shows (`canTag`), and the
//   delete of the Photo, also when it could not show.
export function photoItems(
  viewer: PhotoViewer,
  where: {
    onPending: boolean;
    onBox: number | null;
    portrait: boolean;
    canTag: boolean;
  },
  open: { tag: () => void }
): MenuItem[] {
  if (viewer.pending.get() !== null) {
    return where.onPending
      ? [{ label: 'Discard changes', run: viewer.cancel }]
      : [];
  }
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
  return [...tag, { label: 'Delete photo', run: viewer.askDelete }];
}
