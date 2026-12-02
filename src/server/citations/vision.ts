// Vision Match and the page survey for the Scan viewer. One question looks for
// every estimate on an Image (ADR-0029). The page survey reads the page numbers
// of a Volume. A locate finds every estimate in a Volume (ADR-0032). When no
// page of the Volume is known, the survey comes first. Each step gives its
// cost.

import { estimatesByImage } from '@/common/estimates';
import type { BoxAt } from '@/common/operations';
import type {
  Spend,
  VisionPageTry,
  VisionSurvey,
  VisionTook,
  VolumeLocating
} from '@/common/types';

import { Refusal } from '../operations';
import { ASTIA_FAILED, AstiaError } from './astia/astia';
import type { ImageRef } from './astia/astia';
import type { Citations } from './citations';
import {
  cachedReader,
  claudeReader,
  counting,
  surveyVolume
} from './myheritage';
import type { ClaudeReader, Region, Scan } from './myheritage';
import type { VolumeFacts } from './volume-facts';

// The vision model `model`, which reads the Images from `image` and tells its
// spend. It throws a Refusal when the app cannot use it.
export type VisionReaders = (
  model: string,
  image: (at: ImageRef, region?: Region | null) => Promise<Scan>
) => Promise<SpendingReader>;

export type SpendingReader = Pick<
  ClaudeReader,
  'models' | 'versions' | 'pageNumbers' | 'findEntry' | 'findEntries' | 'spend'
>;

const NO_VISION = 'Vision Match is not set up.';
const NO_KEY = 'Vision Match needs an Anthropic API key. Add one in Settings.';

// Claude reads the scans with the key from `key`. When `key` gives null, Claude
// uses the credentials of the environment. Without those, the app refuses.
export function claudeVision(
  key: () => Promise<{ apiKey: string | null } | null>
): VisionReaders {
  return async (model, image) => {
    const credentials = await key();
    if (credentials === null) throw new Refusal(400, NO_KEY);
    const models = { pages: model, entry: model };
    return claudeReader({ models, image, apiKey: credentials.apiKey });
  };
}

// A failure of a model or a scan gives a refusal in its own words, for the Scan
// viewer. An Astia failure gives the usual refusal.
function failedWith(err: unknown): never {
  if (err instanceof AstiaError || err instanceof Refusal) throw err;
  const words = err instanceof Error ? err.message : String(err);
  throw new Refusal(502, `Vision Match failed: ${words}`);
}

// The spend of the search, over every model that it asked.
function dollarsOf(spend: Record<string, Spend>) {
  return Object.values(spend).reduce<number | null>(
    (sum, s) => (sum === null || s.dollars === null ? null : sum + s.dollars),
    0
  );
}

// Adds the costs of two searches.
function plus(a: VisionTook | null, b: VisionTook): VisionTook {
  if (a === null) return b;
  return {
    model: b.model,
    readings: a.readings + b.readings,
    cached: a.cached + b.cached,
    dollars:
      a.dollars === null || b.dollars === null ? null : a.dollars + b.dollars,
    seconds: a.seconds + b.seconds
  };
}

function tookOf({ model, readings, cached, dollars, seconds }: VisionTook) {
  return { model, readings, cached, dollars, seconds };
}

// The reason that a step stopped, in the words of the app. Any other error is a
// bug.
function refusalOf(err: unknown) {
  if (err instanceof Refusal) return err.message;
  if (err instanceof AstiaError) return ASTIA_FAILED;
  // eslint-disable-next-line @typescript-eslint/only-throw-error -- rethrown as caught
  throw err;
}

interface Options {
  // The vision model. Without it, the app refuses.
  readers: VisionReaders | undefined;
  // The Images that it reads. A queue stops the searches from overloading Astia
  // together.
  image: (at: ImageRef, region?: Region | null) => Promise<Scan>;
  // The folder of the kept readings, so the app asks no question twice.
  readings: string;
  // The Volume facts of the data folder. A survey saves Page pins in them.
  facts: Pick<VolumeFacts, 'survey' | 'pagesOn'>;
}

export function openVision({ readers, image, readings, facts }: Options) {
  // The reader of the model. It counts the asked readings and the readings that
  // it made, because one reading can need two calls.
  async function readerFor(model: string, fresh = false) {
    const reader = await readers!(model, image);
    const made = counting(reader);
    const counted = counting(cachedReader(made.reader, readings, { fresh }));
    const started = performance.now();
    return {
      reader: counted.reader,
      took: (): VisionTook => {
        const asked = counted.asked();
        return {
          model,
          readings: asked,
          cached: asked - made.asked(),
          dollars: dollarsOf(reader.spend()),
          seconds: Math.round((performance.now() - started) / 1000)
        };
      }
    };
  }

  // Looks for the references of the citations on the Image `at` in one question
  // (ADR-0029), and gives the cost.
  async function findAllOnImage(
    citations: Citations,
    asked: { citationIds: number[]; at: BoxAt },
    model: string
  ): Promise<VisionPageTry | { rejected: string }> {
    if (readers === undefined) return { rejected: NO_VISION };
    const { reader, took } = await readerFor(model);
    const found = await citations
      .findAllOnImage(asked.citationIds, asked.at, reader)
      .catch(failedWith);
    return {
      tries: found.map(({ citationId, resolution, missed }) => ({
        links: { citationId, ...resolution },
        missed
      })),
      ...took()
    };
  }

  // Surveys the page numbering of the Volume (ADR-0032), and gives the cost. It
  // starts where the estimates of the dataset cite. Its Page pins belong to the
  // data folder, for every dataset. A `fresh` survey reads every Image again
  // and replaces the vision Page pins of the Volume, as a test.
  async function surveyPages(
    citations: Citations,
    asked: { volumeId: string; volume: string; fresh: boolean },
    model: string
  ): Promise<VisionSurvey | { rejected: string }> {
    if (readers === undefined) return { rejected: NO_VISION };
    const { volumeId, volume, fresh } = asked;
    const rows = await citations.inVolume(volumeId);
    const cited = rows.flatMap(({ citation, link }) =>
      link.certainty === 'estimated' && citation.citedPage !== null
        ? [citation.citedPage]
        : []
    );
    const { reader, took } = await readerFor(model, fresh);
    const surveyed = await facts
      .survey(
        volumeId,
        volume,
        async (images) =>
          await surveyVolume(reader, { volumeId, images }, cited),
        { replace: fresh }
      )
      .catch(failedWith);
    if ('rejected' in surveyed) return surveyed;
    return { pinned: surveyed.pinned, settled: surveyed.settled, ...took() };
  }

  // Locates every estimate in the Volume. `volume` is its label. When no page
  // is read or set, the page survey comes first (Heikki, 2026-11-16). Then the
  // estimates are counted again from the survey. Then the search looks for the
  // estimates of each Image in turn. It reports its progress, and stops at a
  // refused step.
  async function* locateVolume(
    citations: Citations,
    asked: { volumeId: string; volume: string },
    model: string
  ): AsyncGenerator<VolumeLocating> {
    if (readers === undefined) {
      yield { refused: NO_VISION, took: null };
      return;
    }
    const { volumeId, volume } = asked;
    let took: VisionTook | null = null;
    try {
      const pages = await facts.pagesOn(volumeId, volume);
      if (!pages.some((p) => p.by !== null)) {
        yield { surveying: true };
        const surveyed = await surveyPages(
          citations,
          { volumeId, volume, fresh: false },
          model
        );
        if ('rejected' in surveyed) {
          yield { refused: surveyed.rejected, took };
          return;
        }
        took = tookOf(surveyed);
        yield { surveyed };
      }
      const images = estimatesByImage(await citations.inVolume(volumeId));
      const estimates = images.flatMap((on) => on.rows).length;
      for (const [i, on] of images.entries()) {
        yield { searching: { nth: i + 1, images: images.length, estimates } };
        const citationIds = on.rows.map((r) => r.citation.id);
        const at = { volumeId, image: on.image };
        // eslint-disable-next-line no-await-in-loop -- one Image after another
        const found = await findAllOnImage(
          citations,
          { citationIds, at },
          model
        );
        if ('rejected' in found) {
          yield { refused: found.rejected, took };
          return;
        }
        took = plus(took, found);
        yield { tried: found.tries };
      }
    } catch (err) {
      yield { refused: refusalOf(err), took };
      return;
    }
    yield { done: took };
  }

  return { findAllOnImage, surveyPages, locateVolume };
}

export type Vision = ReturnType<typeof openVision>;
