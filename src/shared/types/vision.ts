// The results and the costs of the questions to the vision model (ADR-0029,
// ADR-0032), as the operations report them.

import type { CitationLinks } from './citations';

// The result of a Vision Match of one reference (ADR-0029). `links` gives the
// Links after the try. `missed` is null when the try saved a Match. Otherwise
// it gives the reason.
export interface VisionTry {
  links: CitationLinks;
  missed: string | null;
}

// The result of a page survey of a Volume (ADR-0032). `pinned` is the number of
// saved Page pins. `settled` is true when all readings agree.
export interface VisionSurvey extends VisionTook {
  pinned: number;
  settled: boolean;
}

// The result of one question for all estimates on an Image (ADR-0029). `tries`
// gives the result for each estimate.
export interface VisionPageTry extends VisionTook {
  tries: VisionTry[];
}

// The cost of the questions to the vision model. `readings` is the number of
// questions. `cached` is the number of questions that earlier readings answered
// at no cost. `dollars` is the cost of the rest. `seconds` is the time.
export interface VisionTook {
  model: string;
  readings: number;
  cached: number;
  dollars: number | null;
  seconds: number;
}

// One line of the `locateVolume` operation (ADR-0032). First come the lines of
// the page survey, when no page of the Volume is known. Then come the searches,
// Image by Image, with the tries of each Image. The last line gives the total
// cost, or the reason for the stop.
export type VolumeLocating =
  | { surveying: true }
  | { surveyed: VisionSurvey }
  | { searching: { nth: number; images: number; estimates: number } }
  | { tried: VisionTry[] }
  | { done: VisionTook | null }
  | { refused: string; took: VisionTook | null };
