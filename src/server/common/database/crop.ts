import type { Box } from '@/shared/types';

// The four crop columns of a media link. They hold the Box of a Tag on its
// Photo (ADR-0020). A crop has all four sides or none.
export interface CropColumns {
  crop_top: number | null;
  crop_left: number | null;
  crop_width: number | null;
  crop_height: number | null;
}

// The result is null for a link with no crop.
export function cropBox(r: CropColumns): Box | null {
  const { crop_top: top, crop_left: left } = r;
  const { crop_width: width, crop_height: height } = r;
  return top !== null && left !== null && width !== null && height !== null
    ? { left, top, width, height }
    : null;
}
