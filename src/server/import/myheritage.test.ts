import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { findChild } from '@/server/gedcom/parser';
import type { GedNode } from '@/server/gedcom/parser';

import {
  collectFileUrls,
  convertMyHeritage,
  dropLooseDates,
  dropTags,
  dropUnknownRelations,
  isMyHeritageExport,
  photoNameOf,
  plainEntryPages,
  pruneEmptyLeaves,
  standardUids,
  stripCutouts,
  transformObjes,
  unparkUnassociatedPhotos
} from './myheritage';

function node(
  level: number,
  tag: string,
  value?: string,
  children: GedNode[] = []
): GedNode {
  const n: GedNode = { level, tag, children };
  if (value !== undefined) n.value = value;
  return n;
}

// An OBJE block in the MyHeritage 5.5.1 form. FORM and _POSITION are siblings
// of FILE, not its children.
function obje(file: string, ...extra: GedNode[]): GedNode {
  return node(1, 'OBJE', undefined, [
    node(2, 'FORM', 'jpg'),
    node(2, 'FILE', file),
    ...extra
  ]);
}

function indi(...children: GedNode[]): GedNode {
  return node(0, 'INDI', undefined, children);
}

describe('unparkUnassociatedPhotos', () => {
  test("makes the @I88888888@ photo bucket's photos records of their own", () => {
    const bucket = {
      ...indi(obje('a.jpg', node(2, 'TITL', 'A'))),
      xref: '@I88888888@'
    };
    const person = { ...indi(obje('b.jpg')), xref: '@I500001@' };
    const taken = { ...node(0, 'NOTE', 'x'), xref: '@U1@' };
    const roots = [person, taken, bucket];
    expect(unparkUnassociatedPhotos(roots)).toBe(1);
    expect(roots).toEqual([
      person,
      taken,
      {
        level: 0,
        xref: '@U2@',
        tag: 'OBJE',
        children: [
          node(1, 'FORM', 'jpg'),
          node(1, 'FILE', 'a.jpg'),
          node(1, 'TITL', 'A')
        ]
      }
    ]);
    expect(unparkUnassociatedPhotos(roots)).toBe(0);
  });
});

describe('stripCutouts', () => {
  test('removes OBJE blocks flagged _CUTOUT or _PERSONALPHOTO Y, keeps the rest', () => {
    const root = indi(
      obje('cut.jpg', node(2, '_CUTOUT', 'Y')),
      obje('profile.jpg', node(2, '_PERSONALPHOTO', 'Y')),
      obje('keep.jpg')
    );
    expect(stripCutouts([root])).toBe(2);
    const files = root.children.map((o) => findChild(o, 'FILE')?.value);
    expect(files).toEqual(['keep.jpg']);
  });
});

describe('dropTags', () => {
  test('drops level-keyed tags only at the matching depth', () => {
    const root = indi(
      node(1, '_UID', 'x'),
      obje('a.jpg', node(2, '_FILESIZE', '123'), node(2, '_PRIM', 'Y'))
    );
    const dropped = dropTags([root], new Set(['1\t_UID', '2\t_FILESIZE']));
    expect(dropped).toBe(2);
    expect(findChild(root, '_UID')).toBeUndefined();
    const obj = findChild(root, 'OBJE')!;
    expect(findChild(obj, '_FILESIZE')).toBeUndefined();
    expect(findChild(obj, '_PRIM')?.value).toBe('Y');
  });
});

test('dropLooseDates keeps the date and the place of a photo only', () => {
  const root = indi(
    node(1, 'NAME', 'Liisa', [node(2, '_DATE', '2017')]),
    obje('a.jpg', node(2, '_DATE', '1937'), node(2, '_PLACE', 'Juva'))
  );
  expect(dropLooseDates([root])).toBe(1);
  expect(findChild(findChild(root, 'NAME')!, '_DATE')).toBeUndefined();
  expect(findChild(findChild(root, 'OBJE')!, '_DATE')?.value).toBe('1937');
});

describe('dropUnknownRelations', () => {
  test('drops the empty event of an unknown kind of couple, and keeps the rest', () => {
    function unknown(...more: GedNode[]) {
      return node(1, 'EVEN', undefined, [
        node(2, 'TYPE', 'MYHERITAGE:REL_UNKNOWN'),
        ...more
      ]);
    }
    const partners = node(1, 'EVEN', undefined, [
      node(2, 'TYPE', 'MYHERITAGE:REL_PARTNERS')
    ]);
    const dated = unknown(node(2, 'DATE', '1900'));
    const fam = node(0, 'FAM', undefined, [
      node(1, 'HUSB', '@I1@'),
      unknown(),
      partners,
      dated
    ]);
    const person = indi(unknown());
    expect(dropUnknownRelations([fam, person])).toBe(1);
    expect(fam.children).toEqual([node(1, 'HUSB', '@I1@'), partners, dated]);
    expect(person.children).toHaveLength(1);
  });
});

describe('standardUids', () => {
  test("turns a record's _UID into UID, as written", () => {
    const root = indi(node(1, '_UID', '57946566E10CCFB0735B471A8829D14E'));
    standardUids([root]);
    expect(findChild(root, 'UID')?.value).toBe(
      '57946566E10CCFB0735B471A8829D14E'
    );
    expect(findChild(root, '_UID')).toBeUndefined();
  });
});

describe('plainEntryPages', () => {
  const BAPTISMS =
    'https://www.myheritage.fi/research/collection-30233/suomi-kasteet-1657-1890';
  const RIPPI =
    'https://www.myheritage.fi/research/collection-10509/suomalaiset-rippi-ja-lastenkirjat-1657-1915';

  function citing(page: string) {
    return indi(node(1, 'SOUR', '@S1@', [node(2, 'PAGE', page)]));
  }

  function pageOf(root: GedNode) {
    return findChild(findChild(root, 'SOUR')!, 'PAGE')?.value;
  }

  test("cites a baptism entry by its bare number, the child's or a parent's", () => {
    const roots = ['-', '-F', '-M', ''].map((suffix) =>
      citing(`${BAPTISMS}?itemId=2291819${suffix}&action=showRecord`)
    );
    plainEntryPages(roots);
    expect(roots.map(pageOf)).toEqual(
      Array<string>(4).fill(`${BAPTISMS}?itemId=2291819&action=showRecord`)
    );
  });

  test('drops the site and the person it was saved from', () => {
    const root = citing(
      `${BAPTISMS}?s=SITE&itemId=367772-&action=showRecord&indId=individual-SITE-1500015`
    );
    plainEntryPages([root]);
    expect(pageOf(root)).toBe(`${BAPTISMS}?itemId=367772&action=showRecord`);
  });

  test('leaves the other collections as written', () => {
    const page = `${RIPPI}?itemId=9442069-&action=showRecord`;
    const root = citing(page);
    plainEntryPages([root]);
    expect(pageOf(root)).toBe(page);
  });
});

describe('pruneEmptyLeaves', () => {
  test('drops valueless childless nodes bottom-up', () => {
    const root = indi(
      node(1, 'MARR'),
      node(1, 'BIRT', undefined, [node(2, 'DATE', '1900')])
    );
    expect(pruneEmptyLeaves([root])).toBe(1);
    expect(findChild(root, 'MARR')).toBeUndefined();
    expect(findChild(root, 'BIRT')).toBeDefined();
  });
});

describe('transformObjes', () => {
  test('moves FORM under FILE as a MIME type', () => {
    const root = indi(obje('a.jpg'));
    transformObjes([root]);
    const obj = findChild(root, 'OBJE')!;
    expect(findChild(obj, 'FORM')).toBeUndefined();
    const file = findChild(obj, 'FILE')!;
    expect(findChild(file, 'FORM')?.value).toBe('image/jpeg');
  });

  test('converts _POSITION x1 y1 x2 y2 to a CROP block under FILE', () => {
    const root = indi(obje('a.jpg', node(2, '_POSITION', '217 225 1318 1693')));
    transformObjes([root]);
    const file = findChild(findChild(root, 'OBJE')!, 'FILE')!;
    const crop = findChild(file, 'CROP')!;
    expect(crop).toBeDefined();
    expect(findChild(crop, 'TOP')?.value).toBe('225');
    expect(findChild(crop, 'LEFT')?.value).toBe('217');
    expect(findChild(crop, 'WIDTH')?.value).toBe(String(1318 - 217));
    expect(findChild(crop, 'HEIGHT')?.value).toBe(String(1693 - 225));
  });

  test('keeps the _DATE of an OBJE, and makes its _PLACE a _PLAC', () => {
    const root = indi(
      obje('a.jpg', node(2, '_DATE', '1957'), node(2, '_PLACE', 'Koulu'))
    );
    dropTags([root], new Set(['2\t_ALBUM']));
    transformObjes([root]);
    const obj = findChild(root, 'OBJE')!;
    expect(findChild(obj, '_DATE')?.value).toBe('1957');
    expect(findChild(obj, '_PLACE')).toBeUndefined();
    expect(findChild(obj, '_PLAC')?.value).toBe('Koulu');
  });

  test('leaves a malformed _POSITION untouched', () => {
    const root = indi(obje('a.jpg', node(2, '_POSITION', '1 2 3')));
    transformObjes([root]);
    const obj = findChild(root, 'OBJE')!;
    expect(findChild(obj, '_POSITION')).toBeDefined();
    expect(findChild(findChild(obj, 'FILE')!, 'CROP')).toBeUndefined();
  });
});

describe('collectFileUrls', () => {
  test('returns unique http(s) FILE values, ignoring local paths', () => {
    const root = indi(
      obje('https://x/a.jpg'),
      obje('https://x/a.jpg'),
      obje('local/b.jpg')
    );
    expect(collectFileUrls([root])).toEqual(['https://x/a.jpg']);
  });
});

describe('isMyHeritageExport', () => {
  test('detects the HEAD.SOUR marker', () => {
    const head = node(0, 'HEAD', undefined, [node(1, 'SOUR', 'MYHERITAGE')]);
    expect(isMyHeritageExport([head, indi()])).toBe(true);
  });

  test('detects mhcache.com image URLs', () => {
    const head = node(0, 'HEAD', undefined, []);
    const root = indi(obje('https://sites-cf.mhcache.com/e/1/x.jpg'));
    expect(isMyHeritageExport([head, root])).toBe(true);
  });

  test('is false for an ordinary export', () => {
    const head = node(0, 'HEAD', undefined, [node(1, 'SOUR', 'Gramps')]);
    expect(isMyHeritageExport([head, indi(obje('local/a.jpg'))])).toBe(false);
  });
});

describe('photoNameOf', () => {
  function photo(token: string) {
    return `https://sites-cf.mhcache.com/e/1/${token}/012/345/6789/abc_def.jpg`;
  }

  test('keeps an mhcache photo at the part after its token', () => {
    expect(photoNameOf(photo('tok1'))).toBe('012/345/6789/abc_def.jpg');
    // The token of the next export is different, but the name of the photo is
    // the same.
    expect(photoNameOf(photo('tok2'))).toBe(photoNameOf(photo('tok1')));
  });

  test('hashes any other URL, keeping its extension', () => {
    const name = photoNameOf('https://x/photo.JPG');
    expect(name).toMatch(/^[0-9a-f]{16}\.jpg$/u);
    expect(photoNameOf('https://y/photo.JPG')).not.toBe(name);
    // A tail that is not plain path segments also gets a hash.
    expect(
      photoNameOf('https://sites-cf.mhcache.com/e/1/t/a%20b/c.jpg')
    ).toMatch(/^[0-9a-f]{16}\.jpg$/u);
  });
});

describe('convertMyHeritage', () => {
  let stagingDir = '';

  beforeEach(async () => {
    stagingDir = await mkdtemp(join(tmpdir(), 'myheritage-test-'));
  });
  afterEach(async () => {
    await rm(stagingDir, { recursive: true, force: true });
  });

  // Fetches a photo and writes its URL as its bytes. It keeps the requested
  // URLs. A URL with "dead" in it fails.
  function fakeDownload() {
    const tried: string[] = [];
    async function download(url: string, dest: string) {
      tried.push(url);
      if (url.includes('dead')) return 'fail(403)';
      await Bun.write(dest, url);
      return 'ok';
    }
    return { tried, download };
  }

  test('rewrites fetched URLs to their cache names and leaves failures remote', async () => {
    const root = indi(
      obje('https://x/ok.jpg', node(2, '_CUTOUT', 'Y')),
      obje('https://x/photo.jpg', node(2, '_POSITION', '0 0 10 20')),
      obje('https://x/dead.jpg')
    );
    const { tried, download } = fakeDownload();
    const result = await convertMyHeritage([root], { stagingDir, download });

    // The cutout OBJE is removed, so its URL is never downloaded.
    expect(tried.sort()).toEqual(['https://x/dead.jpg', 'https://x/photo.jpg']);
    expect(result.stripped).toBe(1);
    expect(result).toMatchObject({ downloaded: 1 });
    expect(result.failed).toEqual(['https://x/dead.jpg']);

    const files = root.children.map((o) => findChild(o, 'FILE')!.value);
    expect(files).toContain(photoNameOf('https://x/photo.jpg'));
    // A failed download keeps its remote URL.
    expect(files).toContain('https://x/dead.jpg');
    // A failed download leaves no file under its name.
    const dead = Bun.file(join(stagingDir, photoNameOf('https://x/dead.jpg')));
    expect(await dead.exists()).toBe(false);
  });

  test('fetches a photo once however many URLs name it', async () => {
    function url(token: string) {
      return `https://sites-cf.mhcache.com/e/1/${token}/1/2/3/p.jpg`;
    }
    const first = fakeDownload();
    await convertMyHeritage([indi(obje(url('a')), obje(url('b')))], {
      stagingDir,
      download: first.download
    });
    expect(first.tried).toHaveLength(1);
  });
});
