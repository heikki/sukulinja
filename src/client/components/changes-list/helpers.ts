import { volumeTitle } from '@/client/link-labels';
import { imageLabel, isStale, onLabel, personLabel } from '@/client/on';
import { eventLabel, roleLabel } from '@/common/entry-events';
import { factKindLabel } from '@/common/facts';
import type { Change, ChangeOn, ChangeWhat, PersonRow } from '@/common/types';

function count(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

// The location in a Volume: its Image, or only the Volume.
function inVolume(volume: string, image: number | null) {
  return image === null ? volumeTitle(volume) : imageLabel(volume, image);
}

type RoleChange = Extract<ChangeWhat, { kind: 'role' }>;

// A Role in an entry by its label, "Father". It is "no Role" when there is
// none.
function roleName(role: string | null) {
  if (role === null) return 'no Role';
  return roleLabel(role) ?? role;
}

// The changed Role on the Image: "I C:1, Image 3: Father → Child".
function roleDetail({ volume, image, from, to }: RoleChange) {
  const roles = `${roleName(from)} → ${roleName(to)}`;
  return `${imageLabel(volume, image)}: ${roles}`;
}

type EventChange = Extract<ChangeWhat, { kind: 'event' }>;

// The new Event on the Image: "I C:1, Image 3: Baptism → Burial". With no old
// Event, only the new Event.
function eventDetail({ volume, image, from, to }: EventChange) {
  const events =
    from === null ? eventLabel(to) : `${eventLabel(from)} → ${eventLabel(to)}`;
  return `${imageLabel(volume, image)}: ${events}`;
}

type FactChange = Extract<ChangeWhat, { kind: 'fact' }>;

// An added, changed or deleted Fact, by its kind: "Changed the birth".
function factDone({ did, tag }: FactChange) {
  const kind = factKindLabel(tag).toLowerCase();
  if (did === 'add') return `Added ${aOrAn(kind)} ${kind}`;
  return `${did === 'edit' ? 'Changed' : 'Deleted'} the ${kind}`;
}

function aOrAn(word: string) {
  return /^[aeiou]/.test(word) ? 'an' : 'a';
}

// The value of the Fact, before and after: "1757 → 3.3.1757".
function factDetail({ was, now }: FactChange) {
  if (was === null || now === null) return was ?? now;
  return `${was} → ${now}`;
}

type SupportChange = Extract<ChangeWhat, { kind: 'support' }>;

// A Citation that starts or stops support of a Fact: "Cited for the birth".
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

// A person added, linked or removed from a family, by their relation, as "Added
// as father". Also a changed name or a deleted person.
function personDone(what: PersonChange) {
  if (what.did === 'edit') return 'Changed the name';
  if (what.did === 'delete') return 'Deleted the person';
  return `${PERSON_DID[what.did]} as ${what.relation}`;
}

// The person that they became or stopped as a relative of, "of Juho Virtanen".
// Or the name before and after. The result is null for a family with no other
// named person.
function personDetail(what: PersonChange) {
  if (what.did === 'edit') return `${what.was} → ${what.now}`;
  if (what.did === 'delete') return null;
  return what.of === '' ? null : `of ${what.of}`;
}

// The action of a Change, in a few words.
export function doneLabel(what: ChangeWhat) {
  switch (what.kind) {
    case 'convert':
      if (what.confirmed) return 'Confirmed the Match';
      if (what.moved) return 'Moved the entry';
      if (what.at === 'image') return 'Placed on the Image';
      return what.at === 'entry' ? 'Placed the entry' : 'Placed in the Volume';
    case 'discard':
      return 'Discarded the Box';
    case 'cite':
      return 'Cited the entry';
    case 'uncite':
      return 'Deleted a Citation';
    case 'transcribe':
      return 'Changed what the entry says';
    case 'move':
      return 'Moved the entry';
    case 'role':
      return 'Changed the Role';
    case 'event':
      return 'Changed the kind of entry';
    case 'retext':
      return 'Changed what the source says';
    case 'tag':
      return what.moved ? 'Moved the Tag' : 'Tagged in a photo';
    case 'untag':
      return 'Took back the Tag';
    case 'portrait':
      return 'Chose the portrait';
    case 'photo':
      return what.did === 'add' ? 'Added a photo' : 'Deleted a photo';
    case 'fact':
      return factDone(what);
    case 'support':
      return supportDone(what);
    case 'person':
      return personDone(what);
    case 'import':
      return `Imported ${what.file}`;
    case 'new-dataset':
      return what.copied === undefined
        ? 'Started the dataset'
        : `Copied ${count(what.copied.people, 'person', 'people')} from ${what.copied.from}`;
    case 'addresses-to-places':
      return 'Moved addresses to places';
    case 'places-tidied':
      return 'Wrote places one way';
    case 'switch-filming':
      return 'Switched to the new filming';
  }
}

// The location of the Change, and its other data. This is the Volume and Image,
// the text of a deleted Citation, the file name of a Tag or a Photo, the items
// that an import could not keep, or the Image counts of a filming. The result
// is null when there is nothing more.
export function detailOf(what: ChangeWhat) {
  switch (what.kind) {
    case 'convert': {
      const parts = [inVolume(what.volume, what.image)];
      if (what.citations > 1) {
        parts.push(`in ${count(what.citations, 'Citation', 'Citations')}`);
      }
      if (what.pagePin !== null) parts.push(`pinned page ${what.pagePin}`);
      return parts.join(', ');
    }
    case 'discard':
    case 'cite':
    case 'move':
      return imageLabel(what.volume, what.image);
    case 'role':
      return roleDetail(what);
    case 'event':
      return eventDetail(what);
    case 'uncite':
      return what.cited;
    case 'transcribe':
      return what.text === null
        ? imageLabel(what.volume, what.image)
        : `${imageLabel(what.volume, what.image)}: ${what.text}`;
    case 'retext':
      return [what.cited, what.text].filter((t) => t !== null).join(': ');
    case 'tag':
    case 'untag':
    case 'portrait':
      return what.photo;
    case 'photo':
      return what.did === 'add' || what.people === 0
        ? what.photo
        : `${what.photo}, on ${count(what.people, 'person', 'people')}`;
    case 'fact':
      return factDetail(what);
    case 'support':
      return what.fact;
    case 'person':
      return personDetail(what);
    case 'import':
    case 'new-dataset':
      return null;
    case 'addresses-to-places':
    case 'places-tidied':
      return count(what.facts, 'Fact', 'Facts');
    case 'switch-filming': {
      const images = `${volumeTitle(what.volume)}, ${what.from} → ${what.to} Images`;
      return what.stale === 0
        ? images
        : `${images}, ${count(what.stale, 'pin', 'pins')} left out`;
    }
  }
}

// Changes a GEDCOM name, "Matti /Esimerkki/", into plain text, "Matti Esimerkki".
function plainName(name: string) {
  return name.replaceAll('/', ' ').replaceAll(/\s+/g, ' ').trim();
}

// The person of the Change, as the list names them: the person and their years.
// After a delete, it is their name at that time. The result is null when there
// is no person.
export function whoseLabel(change: Change, persons: Map<number, PersonRow>) {
  const { on, who } = change;
  if (on?.kind === 'image') return onLabel(on, persons);
  if (on !== null) return personLabel(persons, on.personId);
  return who === null ? null : plainName(who);
}

// The line under the action: the person and the location.
export function whereLabel(change: Change, persons: Map<number, PersonRow>) {
  const parts = [whoseLabel(change, persons), detailOf(change.what)];
  return parts.filter((p) => p !== null).join(' · ');
}

// The target of a pick. The result is null for a Change on nothing, or on an
// Image from an earlier filming.
export function leadsTo(change: Change): ChangeOn | null {
  const { on } = change;
  return on === null || isStale(on) ? null : on;
}

function dayKey(d: Date) {
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

// A day as a heading in the list: Today, Yesterday, or its date.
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

// The Changes, newest first in their order, in groups of one day each, in the
// local time.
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

// The time in its day, as hours and minutes.
export function timeLabel(at: string) {
  return new Date(at).toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit'
  });
}
