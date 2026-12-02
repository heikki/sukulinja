// The operations on the Citations of a dataset. They cover the Links of a
// person, a Conversion or a Discard on a reference, and the Entries. They also
// cover the text of a Citation, the Facts that it supports, and the Volumes and
// archives of the Citations.

import { isClaudeModel } from '@/common/assistant-choices';
import type { ClaudeModel } from '@/common/assistant-choices';
import type {
  Box,
  ChurchBookArchive,
  CitationLinks,
  CitationRow,
  PageMark,
  PageNumbering,
  VisionPageTry,
  VisionSurvey,
  VolumeChoices,
  VolumeCitation,
  VolumeContents,
  VolumeLocating,
  VolumePages
} from '@/common/types';

import { entryAskedOf, entryEditOf, entryTargetOf, inEntryOf } from './entries';
import type {
  EntryAsked,
  EntryEdit,
  EntryLines,
  EntryTarget,
  InEntry
} from './entries';
import { answers, asksNothing, streams } from './operation';
import {
  boxOf,
  fieldsOf,
  isId,
  isInteger,
  isName,
  listOf,
  optionalString
} from './read';

// One page, or the two consecutive pages of a spread.
function isPages(value: unknown): value is number[] {
  if (!Array.isArray(value) || !value.every(isId)) return false;
  return (
    value.length <= 1 || (value.length === 2 && value[1] === value[0]! + 1)
  );
}

// The location of the record entry that a Conversion gives: its Box on an
// Image, in pixels of the full-size Image. When a person confirms a Match, the
// Box of the Match is the target.
export interface ConversionTarget {
  volumeId: string;
  image: number;
  box: Box;
}

export interface BoxAt {
  volumeId: string;
  image: number;
}

function conversionTargetOf(value: unknown): ConversionTarget | null {
  const fields = fieldsOf(value);
  if (fields === null || !isName(fields.volumeId)) return null;
  const { volumeId, image, box } = fields;
  if (!isInteger(image)) return null;
  const drawn = boxOf(box);
  return drawn === null ? null : { volumeId, image, box: drawn };
}

function boxAtOf(value: unknown): BoxAt | null {
  const fields = fieldsOf(value);
  if (fields === null) return null;
  const { volumeId, image } = fields;
  return isName(volumeId) && isInteger(image) ? { volumeId, image } : null;
}

export const CITATION_OPERATIONS = {
  // The church-book references of a person. The server sends one line when the
  // Links of each reference resolve.
  personLinks: streams<{ personId: number }, CitationLinks>(
    'Links',
    '{ personId }',
    ({ personId }) => (isId(personId) ? { personId } : null)
  ),

  // Saves a Conversion. The answer is the Links of the reference, resolved
  // again.
  convert: answers<{ citationId: number; at: ConversionTarget }, CitationLinks>(
    'Placing the entry',
    '{ citationId, at: { volumeId, image, box } }',
    ({ citationId, at }) => {
      const target = conversionTargetOf(at);
      return isId(citationId) && target !== null
        ? { citationId, at: target }
        : null;
    }
  ),

  // Removes the Box of the reference at `at`. The Box is from a Conversion or a
  // Match. The answer is the Links of the reference, resolved again.
  discard: answers<{ citationId: number; at: BoxAt }, CitationLinks>(
    'Discard',
    '{ citationId, at: { volumeId, image } }',
    ({ citationId, at }) => {
      const boxAt = boxAtOf(at);
      return isId(citationId) && boxAt !== null
        ? { citationId, at: boxAt }
        : null;
    }
  ),

  // Makes an Entry with one Citation for each named person (ADR-0026). The new
  // Entry replaces the Entry in `replacing` (ADR-0037). The answer gives the
  // new Citations as `volumeCitations` lists them, in the order of the names.
  citeEntry: answers<{ at: EntryTarget; people: InEntry[] }, VolumeCitation[]>(
    'Citing',
    '{ at: { volumeId, image, fileId, box, event, text?, fields?, ticked?, replacing? }, people: [{ personId, role? }] }',
    (body) => {
      const at = entryTargetOf(body.at);
      const people = listOf(body.people, inEntryOf);
      return at === null || people === null ? null : { at, people };
    }
  ),

  // The changes that an Entry would make to the tree, as the Entry pane lists
  // them (ADR-0033).
  entryOffers: answers<EntryAsked, EntryLines>(
    'the lines',
    '{ volumeId, event, people: [{ personId, role? }], fields }',
    entryAskedOf
  ),

  // Changes an Entry as a whole, or refuses all of the edit (ADR-0026). The
  // answer gives its Citations as `volumeCitations` lists them.
  editEntry: answers<{ entryId: number; edit: EntryEdit }, VolumeCitation[]>(
    'Saving',
    '{ entryId, edit: { at?, event?, text?, people?, fields?, ticked? } }',
    ({ entryId, edit }) => {
      const read = entryEditOf(edit);
      return isId(entryId) && read !== null ? { entryId, edit: read } : null;
    }
  ),

  // Sets the text of a Citation. When the Citation has an Entry, the text goes
  // on the Entry, for everyone that cites it. Otherwise the text goes on the
  // Citation.
  retext: answers<{ citationId: number; text: string | null }, undefined>(
    'Saving',
    '{ citationId, text }',
    ({ citationId, text }) => {
      const read = optionalString(text);
      return isId(citationId) && read !== undefined
        ? { citationId, text: read }
        : null;
    }
  ),

  // Deletes an Entry with all its Citations.
  deleteEntry: answers<{ entryId: number }, undefined>(
    'Deleting',
    '{ entryId }',
    ({ entryId }) => (isId(entryId) ? { entryId } : null)
  ),

  // Deletes a Citation made in the app.
  uncite: answers<{ citationId: number }, undefined>(
    'Deleting',
    '{ citationId }',
    ({ citationId }) => (isId(citationId) ? { citationId } : null)
  ),

  // Makes a Citation support a Fact of its person, or stops the support (`on`
  // false). The answer is the changed Citation.
  support: answers<
    { citationId: number; factId: number; on: boolean },
    CitationRow
  >('Saving', '{ citationId, factId, on }', ({ citationId, factId, on }) =>
    isId(citationId) && isId(factId) && typeof on === 'boolean'
      ? { citationId, factId, on }
      : null
  ),

  // Looks for the references of the Citations on one Image, in one question to
  // the vision model `model` (ADR-0029). It saves the Matches that the model
  // confirms.
  findAllOnImage: answers<
    { citationIds: number[]; at: BoxAt; model: ClaudeModel },
    VisionPageTry
  >(
    'Vision Match',
    '{ citationIds, at: { volumeId, image }, model }',
    (asked) => {
      const { citationIds, model } = asked;
      const at = boxAtOf(asked.at);
      return Array.isArray(citationIds) &&
        citationIds.length > 0 &&
        citationIds.every(isId) &&
        at !== null &&
        isClaudeModel(model)
        ? { citationIds, at, model }
        : null;
    }
  ),

  // Reads the page numbers of the Volume with the vision model `model`
  // (ADR-0032). `volume` is the label of the Volume. The operation saves the
  // page numbers as Page pins. With `fresh`, it reads every Image again and
  // replaces the vision Page pins of the Volume.
  surveyPages: answers<
    { volumeId: string; volume: string; model: ClaudeModel; fresh: boolean },
    VisionSurvey
  >(
    'Page survey',
    '{ volumeId, volume, model, fresh }',
    ({ volumeId, volume, model, fresh }) =>
      isName(volumeId) &&
      isName(volume) &&
      isClaudeModel(model) &&
      typeof fresh === 'boolean'
        ? { volumeId, volume, model, fresh }
        : null
  ),

  // Locates every estimate in the Volume with the vision model `model`
  // (ADR-0032). `volume` is the label of the Volume. When no page is known, it
  // first does a page survey. Then it asks one question for the estimates of
  // each Image, and saves the confirmed Matches. It sends one line for each
  // step.
  locateVolume: streams<
    { volumeId: string; volume: string; model: ClaudeModel },
    VolumeLocating
  >(
    'Vision Match',
    '{ volumeId, volume, model }',
    ({ volumeId, volume, model }) =>
      isName(volumeId) && isName(volume) && isClaudeModel(model)
        ? { volumeId, volume, model }
        : null
  ),

  // The Volumes that can hold the reference.
  volumeChoices: answers<{ citationId: number }, VolumeChoices>(
    'the Volumes',
    '{ citationId }',
    ({ citationId }) => (isId(citationId) ? { citationId } : null)
  ),

  // The people of the dataset that cite a Volume, at the locations that their
  // Links give.
  volumeCitations: answers<{ volumeId: string }, VolumeCitation[]>(
    "the Volume's citations",
    '{ volumeId }',
    ({ volumeId }) => (isName(volumeId) ? { volumeId } : null)
  ),

  // The pages on each Image of the Volume, as the estimates count them from the
  // Page pins (ADR-0032). Without pins, the count uses the usual numbering of
  // the Book, from `volume`, the label. The answer also tells what is known of
  // the numbering. The data folder holds the Page pins for all datasets.
  volumePages: answers<{ volumeId: string; volume: string }, VolumePages>(
    "the Volume's pages",
    '{ volumeId, volume }',
    ({ volumeId, volume }) =>
      isName(volumeId) && isName(volume) ? { volumeId, volume } : null
  ),

  // Sets the pages on an Image of the Volume by hand. `volume` is the label of
  // the Volume. The operation saves a hand Page pin of `pages`: one page, or
  // the two consecutive pages of a spread. Null removes that pin. The answer is
  // the pages after the change.
  setImagePage: answers<
    {
      volumeId: string;
      volume: string;
      image: number;
      pages: number[] | null;
    },
    VolumePages
  >(
    'the page',
    '{ volumeId, volume, image, pages }',
    ({ volumeId, volume, image, pages }) =>
      isName(volumeId) &&
      isName(volume) &&
      isId(image) &&
      (pages === null || isPages(pages))
        ? { volumeId, volume, image, pages }
        : null
  ),

  // Removes every Page pin of the Volume, from a person or from the vision
  // model. Then the count uses the usual numbering of the Book. The answer is
  // the pages after the change.
  clearVolumePages: answers<{ volumeId: string; volume: string }, VolumePages>(
    "the Volume's pages",
    '{ volumeId, volume }',
    ({ volumeId, volume }) =>
      isName(volumeId) && isName(volume) ? { volumeId, volume } : null
  ),

  // Marks the page numbers of the Volume as checked, or as none. The mark locks
  // them. Null removes the mark. The answer tells what is known of the
  // numbering after the change. The operation does not ask Astia.
  markPages: answers<
    { volumeId: string; volume: string; as: PageMark | null },
    PageNumbering
  >(
    'Marking the pages',
    '{ volumeId, volume, as }',
    ({ volumeId, volume, as }) =>
      isName(volumeId) &&
      isName(volume) &&
      (as === null || as === 'checked' || as === 'none')
        ? { volumeId, volume, as }
        : null
  ),

  // The archives that hold the church books of the dataset. The most cited
  // archive is first.
  archives: asksNothing<ChurchBookArchive[]>('the church books'),

  // The number of Citations of the dataset that link into each Volume of a
  // parish archive, by Volume id. A Volume with no Citations is not in the
  // answer.
  archiveCitations: answers<{ archiveId: string }, Record<string, number>>(
    "the parish's citations",
    '{ archiveId }',
    ({ archiveId }) => (isName(archiveId) ? { archiveId } : null)
  ),

  // The Astia data about a Volume in one answer: its Images and its archive.
  volume: answers<{ volumeId: string }, VolumeContents>(
    'the Volume',
    '{ volumeId }',
    ({ volumeId }) => (isName(volumeId) ? { volumeId } : null)
  ),

  // Switches the Volume to the new Astia filming. `volume` is the label of the
  // Volume. The answer is the viewer URLs of its Images.
  switchFilming: answers<{ volumeId: string; volume: string }, string[]>(
    'Switching',
    '{ volumeId, volume }',
    ({ volumeId, volume }) =>
      isName(volumeId) && isName(volume) ? { volumeId, volume } : null
  )
};
