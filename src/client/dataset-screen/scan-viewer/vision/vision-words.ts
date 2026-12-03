import { matchAt } from '@/client/common/state/viewer/entry/vision-batch';
import type {
  Surveyed,
  Took
} from '@/client/common/state/viewer/entry/vision-batch';
import { CLAUDE_MODELS } from '@/shared/assistant-choices';
import type { VisionTry } from '@/shared/types';

export function modelLabel(model: string) {
  return CLAUDE_MODELS.find((m) => m.id === model)?.label ?? model;
}

// "$0.004": below one cent, it shows tenths of a cent.
function dollarWords(dollars: number | null) {
  if (dollars === null) return 'cost unknown';
  return `$${dollars.toFixed(dollars < 0.01 ? 3 : 2)}`;
}

export function batchFoundWords(tries: VisionTry[], of: number, image: number) {
  const images = tries.flatMap((t) => {
    const at = matchAt(t);
    return at === null ? [] : [at.image];
  });
  if (images.length === 0) return `Found none of ${of}.`;
  const elsewhere = images
    .filter((at) => at !== image)
    .toSorted((x, y) => x - y);
  const found = `Found ${images.length} of ${of}`;
  const here =
    images.length > elsewhere.length ? ', their boxes on the scan' : '';
  const away =
    elsewhere.length === 0
      ? ''
      : `; ${elsewhere.length} on Image ${[...new Set(elsewhere)].join(', ')}`;
  return `${found}${here}${away}.`;
}

export function surveyWords({ pinned, settled }: Surveyed) {
  if (pinned === 0) return 'No page numbers could be read.';
  const on = pinned === 1 ? '1 Image' : `${pinned} Images`;
  const agree = settled
    ? 'all agreeing'
    : 'some still disagreeing when it ran out of readings';
  return `Page numbers read on ${on}, ${agree}.`;
}

// The number of estimates of a Volume that its batch found, and the result of
// its survey, unless the survey read nothing new: "Found 12 of 30 in this
// Volume. Page numbers read on 9 Images, all agreeing."
export function volumeFoundWords(
  tries: VisionTry[],
  of: number,
  survey: Surveyed | null
) {
  const found = tries.filter((t) => matchAt(t) !== null).length;
  const what = found === 0 ? `Found none of ${of}` : `Found ${found} of ${of}`;
  const read =
    survey === null || survey.readBefore ? '' : ` ${surveyWords(survey)}`;
  return `${what} in this Volume.${read}`;
}

export function costWords(tried: Took) {
  const kept =
    tried.cached === 0 ? '' : `, ${tried.cached} of them kept from before`;
  const plural = tried.readings === 1 ? '' : 's';
  return [
    `${tried.readings} reading${plural}${kept}`,
    dollarWords(tried.dollars),
    `${tried.seconds} s`,
    modelLabel(tried.model)
  ].join(' · ');
}
