import { volumeTitle } from '@/client/common/data/link-labels';
import {
  imageLabel,
  isStale,
  onLabel,
  personLabel
} from '@/client/common/state/on';
import { gedcomDate } from '@/shared/dates';
import { eventLabel, roleLabel } from '@/shared/entries/events';
import { factKindLabel } from '@/shared/facts';
import type { Change, ChangeOn, ChangeWhat, PersonRow } from '@/shared/types';

function count(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

function inVolume(volume: string, image: number | null) {
  return image === null ? volumeTitle(volume) : imageLabel(volume, image);
}

type RoleChange = Extract<ChangeWhat, { kind: 'role' }>;

// An import can put other text, such as a MyHeritage record id, in the Role.
// The list shows a word, such as a GEDCOM role, but not other text.
function roleName(role: string | null) {
  if (role === null) return 'no Role';
  return (
    roleLabel(role) ?? (/^[\p{L} _]+$/u.test(role) ? role : 'unknown Role')
  );
}

function roleDetail({ volume, image, from, to }: RoleChange) {
  const roles = `${roleName(from)} → ${roleName(to)}`;
  return `${imageLabel(volume, image)}: ${roles}`;
}

type EventChange = Extract<ChangeWhat, { kind: 'event' }>;

// With no old Event, only the new Event.
function eventDetail({ volume, image, from, to }: EventChange) {
  const events =
    from === null ? eventLabel(to) : `${eventLabel(from)} → ${eventLabel(to)}`;
  return `${imageLabel(volume, image)}: ${events}`;
}

type FactChange = Extract<ChangeWhat, { kind: 'fact' }>;

function factDone({ did, tag }: FactChange) {
  const kind = factKindLabel(tag).toLowerCase();
  if (did === 'add') return `Added ${aOrAn(kind)} ${kind}`;
  return `${did === 'edit' ? 'Changed' : 'Deleted'} the ${kind}`;
}

function aOrAn(word: string) {
  return /^[aeiou]/.test(word) ? 'an' : 'a';
}

function factDetail({ was, now }: FactChange | NoteChange) {
  if (was === null || now === null) return was ?? now;
  return `${was} → ${now}`;
}

type NoteChange = Extract<ChangeWhat, { kind: 'note' }>;

type PhotoChange = Extract<ChangeWhat, { kind: 'photo' }>;

function photoDone(what: PhotoChange) {
  if (what.did === 'add') return 'Added a photo';
  if (what.did === 'delete') return 'Deleted a photo';
  if (what.did === 'replace') return 'Replaced a photo with a new version';
  return what.now === null
    ? `Removed the ${what.did} of a photo`
    : `Set the ${what.did} of a photo`;
}

// An Origin, title, date or place change gives the text before and after:
// "A → B". A description change gives only the new description, because it
// can be long. An add gives its Origin, if any. A new version gives the old and
// the new file name. These rows open the Photo, so they need no
// file name. whereLabel adds the file name when the Photo is gone. The Photo
// of a delete is always gone, so its row names the file.
function photoDetail(what: PhotoChange) {
  if (what.did === 'add') return what.origin ?? null;
  if (what.did === 'delete') {
    return what.people === 0
      ? what.photo
      : `${what.photo}, on ${count(what.people, 'person', 'people')}`;
  }
  if (what.did === 'replace') return `${what.was} → ${what.photo}`;
  return detailText(what);
}

// The text before and after of a detail of a Photo.
function detailText(what: Extract<PhotoChange, { now: string | null }>) {
  if (what.did === 'description') return what.now ?? what.was;
  // A date shows in the form of the app: "ABT 1937" is "n. 1937".
  function shown(text: string | null) {
    return text !== null && what.did === 'date' ? gedcomDate(text) : text;
  }
  const [was, now] = [shown(what.was), shown(what.now)];
  return was === null || now === null ? (was ?? now) : `${was} → ${now}`;
}

// A note of a Fact names the Fact: "Added a note to the birth".
function noteDone({ did, tag }: NoteChange) {
  const verb = { add: 'Added', edit: 'Changed', delete: 'Deleted' }[did];
  const note = did === 'add' ? 'a note' : 'the note';
  if (tag === null) return `${verb} ${note}`;
  const kind = factKindLabel(tag).toLowerCase();
  return `${verb} ${note} ${did === 'add' ? 'to' : 'of'} the ${kind}`;
}

type SupportChange = Extract<ChangeWhat, { kind: 'support' }>;

function supportDone({ did, tag }: SupportChange) {
  const kind = factKindLabel(tag).toLowerCase();
  return did === 'add'
    ? `Cited for the ${kind}`
    : `Took back the citation for the ${kind}`;
}

type PersonChange = Extract<ChangeWhat, { kind: 'person' }>;

const PERSON_DID = {
  add: 'Added',
  link: 'Linked',
  unlink: 'Removed',
  move: 'Moved'
};

function personDone(what: PersonChange) {
  if (what.did === 'edit') return 'Changed the name';
  if (what.did === 'delete') return 'Deleted the person';
  return `${PERSON_DID[what.did]} as ${what.relation}`;
}

function personDetail(what: PersonChange) {
  if (what.did === 'edit') return `${what.was} → ${what.now}`;
  if (what.did === 'delete') return null;
  return what.of === '' ? null : `of ${what.of}`;
}

type CitationsChange = Extract<ChangeWhat, { kind: 'citations' }>;

function citationsDetail(what: CitationsChange) {
  const counts = [
    ['added', what.added],
    ['changed', what.changed],
    ['removed', what.removed]
  ] as const;
  return counts
    .filter(([, n]) => n > 0)
    .map(([did, n]) => `${did} ${n}`)
    .join(', ');
}

function convertDone(what: Extract<ChangeWhat, { kind: 'convert' }>) {
  if (what.confirmed) return 'Confirmed the Match';
  if (what.moved) return 'Moved the entry';
  if (what.at === 'image') return 'Placed on the Image';
  return what.at === 'entry' ? 'Placed the entry' : 'Placed in the Volume';
}

function convertDetail(what: Extract<ChangeWhat, { kind: 'convert' }>) {
  const parts = [inVolume(what.volume, what.image)];
  if (what.citations > 1) {
    parts.push(`in ${count(what.citations, 'Citation', 'Citations')}`);
  }
  if (what.pagePin !== null) parts.push(`pinned page ${what.pagePin}`);
  return parts.join(', ');
}

function newDatasetDone(what: Extract<ChangeWhat, { kind: 'new-dataset' }>) {
  if (what.copied === undefined) return 'Started the dataset';
  const { people, from } = what.copied;
  return `Copied ${count(people, 'person', 'people')} from ${from}`;
}

function filmingDetail(what: Extract<ChangeWhat, { kind: 'switch-filming' }>) {
  const images = `${volumeTitle(what.volume)}, ${what.from} → ${what.to} Images`;
  return what.stale === 0
    ? images
    : `${images}, ${count(what.stale, 'pin', 'pins')} left out`;
}

function onImage(what: { volume: string; image: number }) {
  return imageLabel(what.volume, what.image);
}

// The row of a Tag, a related person or a portrait names the person and opens
// the Photo. whereLabel adds the file name when the Photo is gone.
function none() {
  return null;
}

type Kind = ChangeWhat['kind'];

// Each kind of Change has its topic, the label of what the person did, and a
// detail. A new kind needs a row here, else the type check fails.
interface KindRow<K extends Kind> {
  topic: ChangeTopic;
  done: (what: Extract<ChangeWhat, { kind: K }>) => string;
  detail: (what: Extract<ChangeWhat, { kind: K }>) => string | null;
}

const KINDS: { [K in Kind]: KindRow<K> } = {
  'convert': { topic: 'sources', done: convertDone, detail: convertDetail },
  'discard': {
    topic: 'sources',
    done: () => 'Discarded the Box',
    detail: onImage
  },
  'cite': { topic: 'sources', done: () => 'Cited the entry', detail: onImage },
  'uncite': {
    topic: 'sources',
    done: () => 'Deleted a Citation',
    detail: (what) => what.cited
  },
  'citations': {
    topic: 'sources',
    done: (what) => `Brought the Citations from ${what.from}`,
    detail: citationsDetail
  },
  'transcribe': {
    topic: 'sources',
    done: () => 'Changed what the entry says',
    detail: (what) =>
      what.text === null ? onImage(what) : `${onImage(what)}: ${what.text}`
  },
  'move': { topic: 'sources', done: () => 'Moved the entry', detail: onImage },
  'role': {
    topic: 'sources',
    done: () => 'Changed the Role',
    detail: roleDetail
  },
  'event': {
    topic: 'sources',
    done: () => 'Changed the kind of entry',
    detail: eventDetail
  },
  'retext': {
    topic: 'sources',
    done: () => 'Changed what the source says',
    detail: (what) =>
      [what.cited, what.text].filter((t) => t !== null).join(': ')
  },
  'tag': {
    topic: 'photos',
    done: (what) =>
      what.moved ? 'Moved the Tag in a photo' : 'Tagged in a photo',
    detail: none
  },
  'untag': {
    topic: 'photos',
    done: () => 'Deleted the Tag in a photo',
    detail: none
  },
  'relate': {
    topic: 'photos',
    done: () => 'Added as related to a photo',
    detail: none
  },
  'unrelate': {
    topic: 'photos',
    done: () => 'Removed as related to a photo',
    detail: none
  },
  'portrait': {
    topic: 'photos',
    done: () => 'Chose the portrait',
    detail: none
  },
  'photo': { topic: 'photos', done: photoDone, detail: photoDetail },
  'fact': { topic: 'people', done: factDone, detail: factDetail },
  'note': { topic: 'people', done: noteDone, detail: factDetail },
  'support': {
    topic: 'sources',
    done: supportDone,
    detail: (what) => what.fact
  },
  'person': { topic: 'people', done: personDone, detail: personDetail },
  'import': {
    topic: 'dataset',
    done: (what) => `Imported ${what.file}`,
    detail: none
  },
  'new-dataset': { topic: 'dataset', done: newDatasetDone, detail: none },
  'addresses-to-places': {
    topic: 'dataset',
    done: () => 'Moved addresses to places',
    detail: (what) => count(what.facts, 'Fact', 'Facts')
  },
  'places-tidied': {
    topic: 'dataset',
    done: () => 'Wrote places one way',
    detail: (what) => count(what.facts, 'Fact', 'Facts')
  },
  'switch-filming': {
    topic: 'sources',
    done: () => 'Switched to the new filming',
    detail: filmingDetail
  }
};

// The row of the kind of the Change. TypeScript cannot tie the kind of `what`
// to its row, so this function widens the row.
function rowOf(what: ChangeWhat) {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- see the comment above
  return KINDS[what.kind] as unknown as KindRow<Kind>;
}

export function doneLabel(what: ChangeWhat) {
  return rowOf(what).done(what);
}

export function detailOf(what: ChangeWhat) {
  return rowOf(what).detail(what);
}

function plainName(name: string) {
  return name.replaceAll('/', ' ').replaceAll(/\s+/g, ' ').trim();
}

// After a delete, it is their name at that time. The result is null when there
// is no person.
export function whoseLabel(change: Change, persons: Map<number, PersonRow>) {
  const { on, who } = change;
  if (on?.kind === 'image') return onLabel(on, persons);
  if (on !== null && on.personId !== null) {
    return personLabel(persons, on.personId);
  }
  return who === null ? null : plainName(who);
}

// The file name of a Photo, when the row cannot open the Photo. A row of a
// delete names its file in its detail.
function goneFile({ what, on }: Change) {
  if (on?.kind === 'photo' || !('photo' in what)) return null;
  return what.kind === 'photo' && what.did === 'delete' ? null : what.photo;
}

// The title of the Photo of the Change, when the Photo has one (ADR-0045).
// `titles` gives the titles of the Photos by their id. A change of the title
// names the title in its detail.
function photoTitle({ what, on }: Change, titles: Map<number, string>) {
  if (on?.kind !== 'photo') return null;
  if (what.kind === 'photo' && what.did === 'title') return null;
  return titles.get(on.photoId) ?? null;
}

export function whereLabel(
  change: Change,
  persons: Map<number, PersonRow>,
  titles = new Map<number, string>()
) {
  const parts = [
    whoseLabel(change, persons),
    photoTitle(change, titles),
    goneFile(change),
    detailOf(change.what)
  ];
  return parts.filter((p) => p !== null).join(' · ');
}

// The result is null for a Change on nothing, or on an Image from an earlier
// filming.
export function leadsTo(change: Change): ChangeOn | null {
  const { on } = change;
  return on === null || isStale(on) ? null : on;
}

function dayKey(d: Date) {
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function dayLabel(d: Date, now: Date) {
  if (dayKey(d) === dayKey(now)) return 'Today';
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (dayKey(d) === dayKey(yesterday)) return 'Yesterday';
  return d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
}

export function byDay(changes: Change[], now = new Date()) {
  const days: Array<{ day: string; changes: Change[] }> = [];
  let last: string | null = null;
  for (const change of changes) {
    const at = new Date(change.at);
    const key = dayKey(at);
    if (key !== last) days.push({ day: dayLabel(at, now), changes: [] });
    days.at(-1)!.changes.push(change);
    last = key;
  }
  return days;
}

// What a Change is about, for the filter of the bar.
//
// - 'people': the people and their Facts and notes.
// - 'sources': the Citations, the Entries and the Volumes. A Support links a
//   Citation to a Fact, so it is here too.
// - 'photos': the Photos, their Tags and the portraits.
// - 'dataset': the dataset as a whole. Only _All_ shows these.
export type ChangeTopic = 'people' | 'sources' | 'photos' | 'dataset';

export function topicOf(what: ChangeWhat): ChangeTopic {
  return rowOf(what).topic;
}

// Null shows every Change.
export function shownChanges(changes: Change[], topic: ChangeTopic | null) {
  return topic === null
    ? changes
    : changes.filter((c) => topicOf(c.what) === topic);
}

function changesCount(n: number) {
  return count(n, 'Change', 'Changes');
}

// The foot: "48 Changes", or "12 of 48 Changes" while a filter hides some.
export function changesSummary(shown: number, all: number) {
  return shown === all ? changesCount(all) : `${shown} of ${changesCount(all)}`;
}

export function timeLabel(at: string) {
  return new Date(at).toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit'
  });
}
