// What a sync changes, in words for the user: "add 2 people, change 5 Facts".
// The words give only counts. So they name no person who may be living.

import type { SyncReport } from '@/shared/types';

function count(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

export function syncWords(r: SyncReport) {
  const parts = [
    ['add', r.added.length, 'person', 'people'],
    ['remove', r.removed.length, 'person', 'people'],
    ['rename', r.names, 'person', 'people'],
    ['add', r.facts.added, 'Fact', 'Facts'],
    ['change', r.facts.changed, 'Fact', 'Facts'],
    ['remove', r.facts.removed, 'Fact', 'Facts'],
    ['move', r.links, 'place in a family', 'places in families'],
    ['add', r.notes.added, 'note', 'notes'],
    ['remove', r.notes.removed, 'note', 'notes'],
    ['change', r.citations.sources, 'source', 'sources'],
    ['change', r.citations.entries, 'Entry', 'Entries'],
    ['add', r.citations.added, 'Citation', 'Citations'],
    ['change', r.citations.changed, 'Citation', 'Citations'],
    ['remove', r.citations.removed, 'Citation', 'Citations'],
    ['change', r.citations.supports, 'support of a Fact', 'supports of Facts'],
    ['add', r.photos.added, 'Photo', 'Photos'],
    ['remove', r.photos.removed, 'Photo', 'Photos'],
    ['change', r.photos.links, 'link on a Photo', 'links on Photos'],
    ['change', r.photos.origins, 'origin of a Photo', 'origins of Photos'],
    [
      'change',
      r.photos.titles,
      'title or description of a Photo',
      'titles or descriptions of Photos'
    ],
    ['add', r.tags.added, 'Tag', 'Tags'],
    ['change', r.tags.changed, 'Tag', 'Tags'],
    ['remove', r.tags.removed, 'Tag', 'Tags']
  ] as const;
  const said = parts
    .filter(([, n]) => n > 0)
    .map(([verb, n, one, many]) => `${verb} ${count(n, one, many)}`);
  return said.length === 0 ? 'nothing to change' : said.join(', ');
}
