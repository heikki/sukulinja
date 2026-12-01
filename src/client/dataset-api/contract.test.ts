// The fetch adapter against the app's own server, in-process: the routes
// and answers the client expects are the ones the server gives.

import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import type Anthropic from '@anthropic-ai/sdk';

import { DEFAULT_CHOICE } from '@/common/assistant-choices';
import { NO_FIELDS } from '@/common/entry-events';
import type { Model } from '@/server/assistant/model';
import {
  IMAGES,
  juvaAstia,
  memoryAstia,
  rippiCitation,
  VOLUMES
} from '@/server/citations/testing';

import { ApiError, NOT_RESPONDING, openDatasetApi } from './';
import type { DatasetApi } from './';
import { ORIGIN, servedDataset } from './served';

// Answers every question the same, as Claude would without asking a tool.
async function cannedAssistant(
  ...[, onText]: Parameters<Model>
): ReturnType<Model> {
  onText('Hei.');
  return await Promise.resolve({
    content: [{ type: 'text', text: 'Hei.', citations: null }],
    stopReason: 'end_turn',
    usage: JSON.parse(
      '{"input_tokens":10,"output_tokens":2}'
    ) as Anthropic.Beta.BetaUsage,
    model: 'claude-opus-5-5'
  });
}

// Juva's first rippikirja, under an id like Astia's own: the app's routes
// take only those.
const VOLUME = '201';
// Where a Conversion puts the record's entry.
const BOX = { left: 10, top: 10, width: 100, height: 20 };
const AT = { volumeId: VOLUME, image: 7, box: BOX };

// Made-up people: a couple and their child.
const GEDCOM = [
  '0 @I1@ INDI',
  '1 NAME Matti /Esimerkki/',
  '1 SEX M',
  '0 @I2@ INDI',
  '1 NAME Maria /Esimerkki/',
  '1 SEX F',
  '0 @I3@ INDI',
  '1 NAME Juho /Esimerkki/',
  '0 @F1@ FAM',
  '1 HUSB @I1@',
  '1 WIFE @I2@',
  '1 CHIL @I3@',
  ''
].join('\n');

let served: Awaited<ReturnType<typeof servedDataset>> | null = null;
let serve: ((req: Request) => Promise<Response>) | null = null;
let api: DatasetApi = openDatasetApi('juva');

beforeEach(async () => {
  const astia = juvaAstia(undefined, { [VOLUME]: VOLUMES['juva-1'] });
  served = await servedDataset(GEDCOM, astia, {
    assistant: cannedAssistant,
    async seed({ db, mediaDir }) {
      const insert = db.prepare(
        `INSERT INTO citations (scope_type, scope_id, page, text, sort_order)
         VALUES ('person', 1, ?, ?, ?)`
      );
      // One in the Volume Astia has, one in a later Volume it doesn't.
      const kept = rippiCitation(5001, '1790 - 1796', 12);
      const later = rippiCitation(5002, '1797 - 1803', 3);
      insert.run(kept.page, kept.text, 0);
      insert.run(later.page, later.text, 1);
      await writeFile(join(mediaDir, 'photo.jpg'), 'jpeg');
    }
  });
  ({ api, serve } = served);
});

afterEach(async () => {
  await served?.close();
});

// What the call failed with; it must fail. An ApiError gives its words.
async function failure(call: Promise<unknown>) {
  return await call
    .then(() => 'succeeded')
    .catch((err: unknown) => (err instanceof ApiError ? err.message : err));
}

async function status(url: string) {
  return (await serve!(new Request(url))).status;
}

describe('the answers', () => {
  test('persons, families and a person', async () => {
    const persons = await api.persons();
    expect(persons.map((p) => p.id).toSorted((a, b) => a - b)).toEqual([
      1, 2, 3
    ]);
    expect(await api.families()).toMatchObject([
      { husband_id: 1, wife_id: 2, child_ids: [3] }
    ]);
    expect(await api.person(1)).toMatchObject({ id: 1 });
  });

  test("a person's Links, one line per church-book reference", async () => {
    const lines = [];
    for await (const line of api.personLinks(1)) lines.push(line);
    // In the order they resolve.
    lines.sort((a, b) => a.citationId - b.citationId);
    expect(lines.map((l) => l.citationId)).toEqual([1, 2]);
    expect(lines[0]).toHaveProperty('links');
    expect(lines[1]).toEqual({ citationId: 2, unlinked: 'no-volume' });
  });

  test('a Conversion answers the reference resolved again', async () => {
    const resolved = await api.convert(1, AT);
    expect(resolved).toMatchObject({
      citationId: 1,
      links: [{ volumeId: VOLUME, image: 7, certainty: 'hand' }]
    });
  });

  test('an Entry made, edited as a whole, and deleted', async () => {
    const box = { left: 100, top: 400, width: 300, height: 30 };
    const at = { volumeId: VOLUME, image: 9, fileId: `${VOLUME}-f9`, box };
    const [made] = await api.citeEntry(
      { ...at, event: 'CHR', text: 'Talo', fields: NO_FIELDS, ticked: [] },
      [{ personId: 2, role: 'CHIL' }]
    );
    const entryId = made!.citation.entryId!;
    const moved = { ...box, top: 450 };
    const edited = await api.editEntry(entryId, {
      at: { ...at, box: moved },
      text: ' Talo  3 ',
      people: [
        { personId: 2, role: 'CHIL' },
        { personId: 3, role: 'FATH' }
      ]
    });
    const now = { citation: { entryId, text: 'Talo 3' }, link: { box: moved } };
    expect(edited).toMatchObject([
      { personId: 2, ...now },
      { personId: 3, ...now }
    ]);
    expect(await failure(api.editEntry(entryId, { people: [] }))).toBe(
      'Name someone in it.'
    );
    expect(await failure(api.editEntry(99, { text: 'x' }))).toBe(
      'entry or person not found'
    );
    await api.deleteEntry(entryId);
    expect(await failure(api.deleteEntry(entryId))).toBe('entry not found');
  });

  test("a Discard takes a Match's Box back to the estimate, once", async () => {
    // As Vision Match saves one: a Conversion would convert the
    // reference to a Citation of its Image instead (ADR-0016).
    served!.db().run(
      `UPDATE citations SET link_volume_id = ?, link_volume = ?,
         link_image = 7, link_file_id = ?, link_box_left = 100,
         link_box_top = 400, link_box_width = 300, link_box_height = 30,
         link_by = 'vision'
       WHERE id = 1`,
      [VOLUME, VOLUMES['juva-1'], `${VOLUME}-f7`]
    );
    const resolved = await api.discard(1, { volumeId: VOLUME, image: 7 });
    expect(resolved).toMatchObject({
      citationId: 1,
      links: [{ volumeId: VOLUME, certainty: 'estimated' }]
    });
    expect(await failure(api.discard(1, { volumeId: VOLUME, image: 7 }))).toBe(
      'There is no box there to discard.'
    );
  });

  test('Reminders, written, listed, changed and deleted', async () => {
    const onPerson = await api.remind(' Look for a second wife \n', {
      personId: 3
    });
    expect(onPerson).toMatchObject({
      text: 'Look for a second wife',
      on: { kind: 'person', personId: 3 },
      done: null
    });
    const image = { volumeId: VOLUME, volume: VOLUMES['juva-1'], image: 7 };
    await api.remind('Later hand', { ...image, fileId: `${VOLUME}-f7` });
    await api.remind('Before the re-scan', { ...image, fileId: 'gone' });
    const about = await api.remind('His hand?', {
      ...image,
      fileId: `${VOLUME}-f7`,
      personId: 3
    });
    expect(about.on).toMatchObject({ kind: 'image', image: 7, personId: 3 });
    await api.deleteReminder(about.id);

    const listed = await api.reminders();
    expect(listed.map((r) => r.text)).toEqual([
      'Before the re-scan',
      'Later hand',
      'Look for a second wife'
    ]);
    expect(listed.map((r) => r.on?.kind === 'image' && r.on.stale)).toEqual([
      true,
      false,
      false
    ]);

    const done = await api.changeReminder(onPerson.id, { done: true });
    expect(typeof done.done).toBe('string');
    const reopened = await api.changeReminder(onPerson.id, {
      text: 'Look for a third wife',
      done: false
    });
    expect(reopened).toMatchObject({
      text: 'Look for a third wife',
      done: null
    });

    await api.deleteReminder(onPerson.id);
    expect(await api.reminders()).toHaveLength(2);
    expect(await failure(api.deleteReminder(onPerson.id))).toBe(
      'reminder not found'
    );
    expect(await failure(api.remind(' ', { personId: 3 }))).toBe(
      'A Reminder needs some text.'
    );
    expect(await failure(api.remind('Who?', { personId: 99 }))).toBe(
      'person not found'
    );
  });

  test("a person's Facts, added, changed and deleted, and a marriage", async () => {
    const blank = { date: '', place: '', address: '', value: '', type: '' };
    const birth = await api.addFact(3, {
      ...blank,
      tag: 'BIRT',
      familyId: null,
      date: '3.3.1761'
    });
    await api.editFact(3, birth, { ...blank, date: '4.3.1761', place: 'Juva' });
    expect((await api.person(3)).facts).toMatchObject([
      { id: birth, tag: 'BIRT', date: '4 MAR 1761', place: 'Juva' }
    ]);
    const marriage = await api.addFact(2, {
      ...blank,
      tag: 'MARR',
      familyId: 1,
      date: '1760'
    });
    expect((await api.person(1)).facts).toMatchObject([
      { id: marriage, familyId: 1, spouse: 'Maria Esimerkki' }
    ]);
    expect(await api.places()).toEqual(['Juva']);
    await api.deleteFact(3, birth);
    expect((await api.person(3)).facts).toEqual([]);
    expect(await failure(api.deleteFact(3, birth))).toBe('fact not found');
    expect(
      await failure(
        api.addFact(3, { ...blank, tag: 'BIRT', familyId: null, date: 'x' })
      )
    ).toStartWith('Write the date like this:');
    expect(
      await failure(api.addFact(99, { ...blank, tag: 'BIRT', familyId: null }))
    ).toBe('person not found');
    const did = (await api.changes()).map((c) => c.what);
    expect(did).toMatchObject([
      { kind: 'fact', did: 'delete' },
      { kind: 'fact', did: 'add', tag: 'MARR' },
      { kind: 'fact', did: 'edit', was: '3.3.1761', now: '4.3.1761 · Juva' },
      { kind: 'fact', did: 'add', tag: 'BIRT' }
    ]);
  });

  test('the Changes, cleared', async () => {
    const blank = { date: '', place: '', address: '', value: '', type: '' };
    await api.addFact(3, { ...blank, tag: 'BIRT', familyId: null });
    expect(await api.changes()).toHaveLength(1);
    await api.clearChanges();
    expect(await api.changes()).toEqual([]);
  });

  test('a relative added to someone, or linked, in their family, and why not', async () => {
    function who(given: string, surname = 'Esimerkki') {
      return { given, surname, sex: 'M' } as const;
    }
    const brother = await api.addRelative(3, {
      relation: 'sibling',
      who: who('Pekka'),
      familyId: null
    });
    expect((await api.persons()).find((p) => p.id === brother)).toMatchObject({
      given: 'Pekka',
      sex: 'M'
    });
    expect(await api.families()).toEqual([
      { id: 1, husband_id: 1, wife_id: 2, child_ids: [3, brother] }
    ]);
    expect(
      await api.addRelative(brother, {
        relation: 'spouse',
        who: { personId: 2 },
        familyId: null
      })
    ).toBe(2);
    expect(
      await failure(
        api.addRelative(3, {
          relation: 'father',
          who: who('', ''),
          familyId: null
        })
      )
    ).toBe('Write a name.');
    expect(
      await failure(
        api.addRelative(99, {
          relation: 'child',
          who: who('X'),
          familyId: null
        })
      )
    ).toBe('person not found');
    expect((await api.changes()).map((c) => c.what)).toMatchObject([
      {
        kind: 'person',
        did: 'link',
        relation: 'spouse',
        of: 'Pekka Esimerkki'
      },
      { kind: 'person', did: 'add', relation: 'sibling', of: 'Juho Esimerkki' }
    ]);
  });

  test('a person taken out of a family, unless it cuts someone off', async () => {
    expect(await failure(api.unlink(3, 1))).toBe(
      'That would cut someone off from the tree.'
    );
    await api.addRelative(3, {
      relation: 'spouse',
      who: { personId: 2 },
      familyId: null
    });
    await api.unlink(3, 1);
    expect(await api.families()).toEqual([
      { id: 1, husband_id: 1, wife_id: 2, child_ids: [] },
      { id: 2, husband_id: 3, wife_id: 2, child_ids: [] }
    ]);
    expect(await failure(api.unlink(3, 1))).toBe('person not found');
    expect((await api.changes())[0]!.what).toEqual({
      kind: 'person',
      did: 'unlink',
      relation: 'child',
      of: 'Matti Esimerkki and Maria Esimerkki'
    });
  });

  test('a person moved to another family, and why not', async () => {
    await api.move(3, 1, { personId: 1 });
    expect(await api.families()).toEqual([
      { id: 1, husband_id: 1, wife_id: 2, child_ids: [] },
      { id: 2, husband_id: 1, wife_id: null, child_ids: [3] }
    ]);
    expect(await failure(api.move(3, 2, { personId: 3 }))).toBe(
      "They can't be their own relative."
    );
    expect(await failure(api.move(3, 1, { familyId: 2 }))).toBe(
      'person not found'
    );
    expect((await api.changes())[0]!.what).toEqual({
      kind: 'person',
      did: 'move',
      relation: 'child',
      of: 'Matti Esimerkki'
    });
  });

  test('a person deleted, unless it cuts someone off', async () => {
    expect(await failure(api.deletePerson(99))).toBe('person not found');
    await api.deletePerson(3);
    expect(
      (await api.persons()).map((p) => p.id).sort((a, b) => a - b)
    ).toEqual([1, 2]);
    expect(await api.families()).toEqual([
      { id: 1, husband_id: 1, wife_id: 2, child_ids: [] }
    ]);
    await api.deletePerson(2);
    expect(await failure(api.deletePerson(1))).toBe(
      "The last person can't be deleted."
    );
    expect((await api.changes())[0]).toMatchObject({
      on: null,
      who: 'Maria /Esimerkki/',
      what: { kind: 'person', did: 'delete' }
    });
  });

  test("a person's name and sex changed, and why not", async () => {
    await api.editPerson(3, { given: 'Juho', surname: 'Malli', sex: 'M' });
    expect((await api.persons()).find((p) => p.id === 3)).toMatchObject({
      given: 'Juho',
      surname: 'Malli',
      sex: 'M'
    });
    expect(
      await failure(api.editPerson(3, { given: '', surname: '', sex: 'M' }))
    ).toBe('Write a name.');
    expect(
      await failure(api.editPerson(99, { given: 'X', surname: '', sex: 'M' }))
    ).toBe('person not found');
    expect((await api.person(3)).id).toBe(3);
  });

  test('a Photo added from disk, served, and deleted', async () => {
    const file = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'Talo.jpg', {
      type: 'image/jpeg'
    });
    const added = await api.addPhoto(file);
    expect(added).toMatchObject({ already: false, photo: { people: [] } });
    expect(await api.addPhoto(file)).toEqual({ ...added, already: true });
    expect(await status(api.mediaUrl(added.photo.path))).toBe(200);
    expect(await status(api.photoThumbUrl(added.photo.path))).toBe(200);
    expect(await failure(api.addPhoto(new File(['x'], 'kirje.txt')))).toBe(
      "kirje.txt isn't a picture"
    );
    await api.deletePhoto(added.photo.id);
    expect(await api.photos()).toEqual([]);
    expect(await status(api.mediaUrl(added.photo.path))).toBe(404);
    expect(await failure(api.deletePhoto(added.photo.id))).toBe(
      'photo not found'
    );
    expect((await api.changes()).map((c) => c.what)).toEqual([
      { kind: 'photo', did: 'delete', photo: 'Talo.jpg', people: 0 },
      { kind: 'photo', did: 'add', photo: 'Talo.jpg' }
    ]);
  });

  test("a Volume's Images and archive, and its citations", async () => {
    const volume = await api.volume(VOLUME);
    expect(volume.images).toHaveLength(IMAGES);
    expect(volume).toHaveProperty('archive');
    const rows = await api.volumeCitations(VOLUME);
    expect(rows.map((r) => r.personId)).toEqual([1]);
  });

  test('the URLs it builds are served', async () => {
    expect(await status(api.imageUrl(VOLUME, 2, 0))).toBe(200);
    expect(api.imageUrl(VOLUME, 2, 3)).toEndWith('/images/2?retry=3');
    expect(await status(api.imageUrl(VOLUME, 2, 3))).toBe(200);
    expect(await status(api.thumbUrl(VOLUME, 2))).toBe(200);
    expect(await status(api.mediaUrl('photo.jpg'))).toBe(200);
    // Switched to a re-scan, a Volume's Images are at new URLs.
    const before = api.imageUrl(VOLUME, 2, 0);
    await api.switchFilming(VOLUME, 'Volume');
    expect(api.imageUrl(VOLUME, 2, 0)).not.toBe(before);
    expect(await status(api.imageUrl(VOLUME, 2, 0))).toBe(200);
  });
});

describe('the assistant', () => {
  test('answers a question in a conversation, and forgets it', async () => {
    const asked = { conversation: null, text: 'Hei', personId: 1, onChart: [] };
    const events = await Array.fromAsync(
      api.ask({ ...asked, ...DEFAULT_CHOICE, style: 'normal' })
    );
    expect(events[0]!.type).toBe('conversation');
    expect(events[1]).toEqual({ type: 'text', text: 'Hei.' });
    expect(events[2]).toMatchObject({ type: 'done', ended: 'answered' });
    const id = (events[0] as { id: string }).id;
    await api.forgetConversation(id);
    // Asked only by POST, as every operation is.
    expect(await status(`${ORIGIN}/d/juva/api/forgetConversation`)).toBe(405);
  });
});

describe('failing', () => {
  test("says why in the server's words", async () => {
    expect(await failure(api.person(99))).toBe('person not found');
    expect(await failure(api.convert(9, AT))).toBe('citation not found');
  });

  test('says when Astia fails', async () => {
    ({ api, serve } = served!.servedOver(memoryAstia({}, { down: true })));
    expect(await failure(api.volume(VOLUME))).toBe(
      "Astia couldn't be reached or gave no answer."
    );
  });

  test("says when the app can't be reached", async () => {
    const away = openDatasetApi('juva', {
      fetch: async () => await Promise.reject(new TypeError('Load failed')),
      origin: ORIGIN
    });
    expect(await failure(away.persons())).toBe(NOT_RESPONDING);
  });

  test('a bug is thrown on as it is', async () => {
    const broken = openDatasetApi('juva', {
      fetch: async () => await Promise.resolve(new Response('{\n')),
      origin: ORIGIN
    });
    expect(await failure(broken.persons())).toBeInstanceOf(SyntaxError);
    expect(await failure(broken.personLinks(1).next())).toBeInstanceOf(
      SyntaxError
    );
  });

  test("a person's Links cut off are the app not responding", async () => {
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.error(new TypeError('network connection was lost'));
      }
    });
    const cut = openDatasetApi('juva', {
      fetch: async () => await Promise.resolve(new Response(body)),
      origin: ORIGIN
    });
    expect(await failure(cut.personLinks(1).next())).toBe(NOT_RESPONDING);
  });
});

describe('aborting', () => {
  test('rejects with the reason, even once answered', async () => {
    const abort = new AbortController();
    const reason = new Error('superseded');
    const asked = api.persons(abort.signal);
    abort.abort(reason);
    expect(await failure(asked)).toBe(reason);
  });

  test("ends a person's Links with the reason", async () => {
    const abort = new AbortController();
    const reason = new Error('superseded');
    const lines = api.personLinks(1, abort.signal);
    expect((await lines.next()).done).toBe(false);
    abort.abort(reason);
    expect(await failure(lines.next())).toBe(reason);
  });

  test('before a call is answered, too', async () => {
    const reason = new Error('superseded');
    const lines = api.personLinks(1, AbortSignal.abort(reason));
    expect(await failure(lines.next())).toBe(reason);
  });
});
