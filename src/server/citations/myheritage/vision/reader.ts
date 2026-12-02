// The Reader: a vision model that answers two questions about one Image of a
// Volume. The search depends only on this interface. The real Reader is in
// claude-reader.ts. The Scan viewer runs it when a person asks (ADR-0029).
//
// "Unreadable" and "not found" are answers, not errors. The survey skips an
// unclear page number and does not guess it. A refusal of the model is also
// "unreadable".

import { createHash } from 'node:crypto';
import { rename } from 'node:fs/promises';
import { join } from 'node:path';

import type { ImageRef } from '../../astia/astia';
import type { EntryName, Household } from '../record';

// The location of an entry on an Image, in fractions of its width and height. A
// reading gives this, whatever the size of the Image that the model read. A
// saved Box is in pixels of the full-size Image (see Box).
export interface Fractions {
  left: number;
  top: number;
  width: number;
  height: number;
}

// The person to look for. It has the name from the tree or the citation. When
// known, it also has the event date (YYYY-MM-DD, or a shorter prefix), the
// village, the household, and the other people of an index entry.
export interface Person {
  name: string;
  date?: string | null;
  village?: string | null;
  household?: Household | null;
  named?: EntryName[];
}

export interface Unreadable {
  unreadable: true;
}

// The Page numbers on the Image: one for a book that numbers spreads, two for a
// book that numbers pages.
export type PagesReading = { pages: number[] } | Unreadable;

// Tells whether the Image has the person, and the confidence of the model from
// 0 to 1. When the model finds the person, the reading also gives the birth
// year beside the name, the date of the baptism or marriage (YYYY-MM-DD, or
// null when no date is written), and the location of the entry.
export type EntryReading =
  | {
      found: boolean;
      confidence: number;
      bornYear?: number | null;
      date?: string | null;
      box?: Fractions | null;
    }
  | Unreadable;

export type Question = 'pages' | 'entry';

export interface Reader {
  // The model for each question. The cache keeps the readings for each model.
  models: Record<Question, string>;
  // The version of a question. A change to a question changes its version, so
  // the reader asks again for the earlier readings.
  versions?: Partial<Record<Question, string>>;
  pageNumbers: (at: ImageRef) => Promise<PagesReading>;
  findEntry: (at: ImageRef, person: Person) => Promise<EntryReading>;
  // Finds each of `people` on the Image with one question, in their order. This
  // asks for every estimate on the Image at the same time, with the find-entry
  // model (ADR-0029).
  findEntries?: (at: ImageRef, people: Person[]) => Promise<EntryReading[]>;
}

function isUnreadable(reading: object): reading is Unreadable {
  return 'unreadable' in reading;
}

function yearOf(text: string | null | undefined) {
  const year = /1[5-9]\d\d/.exec(text ?? '')?.[0];
  return year === undefined ? null : Number(year);
}

// Books written years apart can give birth years that are different by one.
const BIRTH_YEAR_SLACK = 1;
// The maximum difference in days between the date of an entry and the cited
// date. This allows a misread day, or a month.
const DATE_SLACK_DAYS = 31;

// The day count of a date, with months of 31 days. This is accurate enough to
// compare dates within weeks. A date with only a year or a month runs from its
// first day to its last day.
function dayCount(date: string, end: boolean) {
  const [y, m, d] = date.split('-').map(Number);
  const month = m ?? (end ? 12 : 1);
  const day = d ?? (end ? 31 : 1);
  return (y! * 12 + month) * 31 + day;
}

// True when the written date of the entry is within the slack of the cited
// date. The cited date can have only a month or a year.
function sameEvent(cited: string, written: string) {
  const day = dayCount(written, false);
  return (
    day >= dayCount(cited, false) - DATE_SLACK_DAYS &&
    day <= dayCount(cited, true) + DATE_SLACK_DAYS
  );
}

type Found = Exclude<EntryReading, Unreadable>;

// When the reference cites the date of the event, the entry must have the same
// date. An entry with no read date does not agree, because a name alone has
// matched another entry months away.
function datesAgree(person: Person, reading: Found) {
  const cited = person.date ?? null;
  if (cited === null) return true;
  const written = reading.date ?? null;
  return written !== null && sameEvent(cited, written);
}

// When the record and the scan both give a birth year, the two years must
// agree.
function bornAgree(person: Person, reading: Found) {
  const known = yearOf(person.household?.born);
  const read = reading.bornYear ?? null;
  return (
    known === null ||
    read === null ||
    Math.abs(known - read) <= BIRTH_YEAR_SLACK
  );
}

// True when a reading confirms the person. The model found the person, the
// entry has the cited date, and the birth year agrees with the record. The
// birth year tells apart two people with one name. The date tells apart two
// entries of one family. These checks apply whatever the model concluded.
export function confirms(person: Person, reading: EntryReading) {
  if (isUnreadable(reading) || !reading.found) return false;
  return datesAgree(person, reading) && bornAgree(person, reading);
}

// ---------------------------------------------------------------- cache

// The version of the question for several people at the same time.
const ENTRIES_VERSION = '1';

// Keeps every reading on disk. There is one file for each Volume, Image,
// question (with its person) and model. Thus a new run asks nothing two times,
// and a changed model reads again. `fresh` reads everything again and keeps the
// new readings.
export function cachedReader(
  reader: Reader,
  dir: string,
  { fresh = false } = {}
): Reader {
  const findEntries = reader.findEntries;
  async function cached<T>(
    at: ImageRef,
    question: Question | 'entries',
    person: Person | Person[] | null,
    read: () => Promise<T>
  ) {
    const asked = question === 'entries' ? 'entry' : question;
    const model = reader.models[asked];
    const version =
      question === 'entries' ? ENTRIES_VERSION : reader.versions?.[question];
    const key = JSON.stringify(
      version === undefined
        ? [question, model, person]
        : [question, model, version, person]
    );
    const hash = createHash('sha1').update(key).digest('hex').slice(0, 16);
    const path = join(dir, at.volumeId, `${at.image}-${question}-${hash}.json`);
    const file = Bun.file(path);
    if (!fresh && (await file.exists())) {
      return ((await file.json()) as { answer: T }).answer;
    }
    const answer = await read();
    // The reader writes a temporary file and then moves it in. Thus a stopped
    // run never leaves half a file.
    const body = { ...at, question, model, person, answer };
    await Bun.write(`${path}.part`, `${JSON.stringify(body)}\n`);
    await rename(`${path}.part`, path);
    return answer;
  }
  return {
    models: reader.models,
    ...(reader.versions === undefined ? {} : { versions: reader.versions }),
    pageNumbers: async (at) =>
      await cached(at, 'pages', null, async () => await reader.pageNumbers(at)),
    findEntry: async (at, person) =>
      await cached(
        at,
        'entry',
        person,
        async () => await reader.findEntry(at, person)
      ),
    ...(findEntries === undefined
      ? {}
      : {
          findEntries: async (at: ImageRef, people: Person[]) =>
            await cached(
              at,
              'entries',
              people,
              async () => await findEntries(at, people)
            )
        })
  };
}
