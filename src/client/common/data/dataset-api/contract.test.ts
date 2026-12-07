// Tests the fetch adapter against the server of the app, in-process. The routes
// and answers that the client expects are the routes and answers of the server.

import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import { AT, BOX, contractDataset, VOLUME } from '@test/contract-dataset';
import { ORIGIN } from '@test/served-dataset';

import { IMAGES, memoryAstia, VOLUMES } from '@/server/books/testing';
import { DEFAULT_CHOICE } from '@/shared/assistant-choices';
import { NO_FIELDS } from '@/shared/entries/events';
import { OPERATIONS } from '@/shared/operations';

import { ApiError, NOT_RESPONDING, openDatasetApi } from '.';
import type { DatasetApi } from '.';
import { ASKED_ELSEWHERE, askedTally } from './contract-coverage';

let served: Awaited<ReturnType<typeof contractDataset>> | null = null;
let serve: ((req: Request) => Promise<Response>) | null = null;
let api: DatasetApi = openDatasetApi('juva');

beforeEach(async () => {
  served = await contractDataset();
  ({ api, serve } = served);
});

// The calls to the served datasets of this file, over all its tests.
const tally = askedTally();

afterEach(async () => {
  tally.add(served);
  await served?.close();
});

// The error of the call. The call must fail. An ApiError gives its words.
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
    expect(await api.person({ personId: 1 })).toMatchObject({ id: 1 });
  });

  test("a person's Links, one line per church-book reference", async () => {
    const lines = [];
    for await (const line of api.personLinks({ personId: 1 })) lines.push(line);
    // In the order of their resolution.
    lines.sort((a, b) => a.citationId - b.citationId);
    expect(lines.map((l) => l.citationId)).toEqual([1, 2]);
    expect(lines[0]).toHaveProperty('links');
    expect(lines[1]).toEqual({ citationId: 2, unlinked: 'no-volume' });
  });

  test('a Conversion answers the reference resolved again', async () => {
    const resolved = await api.convert({ citationId: 1, at: AT });
    expect(resolved).toMatchObject({
      citationId: 1,
      links: [{ volumeId: VOLUME, image: 7, certainty: 'hand' }]
    });
  });

  test('an Entry made, edited as a whole, and deleted', async () => {
    const box = { left: 100, top: 400, width: 300, height: 30 };
    const at = { volumeId: VOLUME, image: 9, fileId: `${VOLUME}-f9`, box };
    const [made] = await api.citeEntry({
      at: { ...at, event: 'CHR', text: 'Talo', fields: NO_FIELDS, ticked: [] },
      people: [{ personId: 2, role: 'CHIL' }]
    });
    const entryId = made!.citation.entryId!;
    const moved = { ...box, top: 450 };
    const edited = await api.editEntry({
      entryId,
      edit: {
        at: { ...at, box: moved },
        text: ' Talo  3 ',
        people: [
          { personId: 2, role: 'CHIL' },
          { personId: 3, role: 'FATH' }
        ]
      }
    });
    const now = { citation: { entryId, text: 'Talo 3' }, link: { box: moved } };
    expect(edited).toMatchObject([
      { personId: 2, ...now },
      { personId: 3, ...now }
    ]);
    expect(
      await failure(api.editEntry({ entryId, edit: { people: [] } }))
    ).toBe('Name someone in it.');
    expect(
      await failure(api.editEntry({ entryId: 99, edit: { text: 'x' } }))
    ).toBe('entry or person not found');
    await api.deleteEntry({ entryId });
    expect(await failure(api.deleteEntry({ entryId }))).toBe('entry not found');
  });

  test("a Discard takes a Match's Box back to the estimate, once", async () => {
    // As Vision Match saves it. A Conversion would change the reference to a
    // Citation of its Image (ADR-0016).
    served!.db().run(
      `UPDATE citations SET link_volume_id = ?, link_volume = ?,
         link_image = 7, link_file_id = ?, link_box_left = 100,
         link_box_top = 400, link_box_width = 300, link_box_height = 30,
         link_by = 'vision'
       WHERE id = 1`,
      [VOLUME, VOLUMES['juva-1'], `${VOLUME}-f7`]
    );
    const resolved = await api.discard({
      citationId: 1,
      at: { volumeId: VOLUME, image: 7 }
    });
    expect(resolved).toMatchObject({
      citationId: 1,
      links: [{ volumeId: VOLUME, certainty: 'estimated' }]
    });
    expect(
      await failure(
        api.discard({ citationId: 1, at: { volumeId: VOLUME, image: 7 } })
      )
    ).toBe('There is no box there to discard.');
  });

  test('Reminders, written, listed, changed and deleted', async () => {
    const onPerson = await api.remind({
      text: ' Look for a second wife \n',
      on: {
        personId: 3
      }
    });
    expect(onPerson).toMatchObject({
      text: 'Look for a second wife',
      on: { kind: 'person', personId: 3 },
      done: null
    });
    const image = { volumeId: VOLUME, volume: VOLUMES['juva-1'], image: 7 };
    await api.remind({
      text: 'Later hand',
      on: { ...image, fileId: `${VOLUME}-f7` }
    });
    await api.remind({
      text: 'Before the re-scan',
      on: { ...image, fileId: 'gone' }
    });
    const about = await api.remind({
      text: 'His hand?',
      on: {
        ...image,
        fileId: `${VOLUME}-f7`,
        personId: 3
      }
    });
    expect(about.on).toMatchObject({ kind: 'image', image: 7, personId: 3 });
    await api.deleteReminder({ id: about.id });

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

    const done = await api.changeReminder({
      id: onPerson.id,
      change: { done: true }
    });
    expect(typeof done.done).toBe('string');
    const reopened = await api.changeReminder({
      id: onPerson.id,
      change: {
        text: 'Look for a third wife',
        done: false
      }
    });
    expect(reopened).toMatchObject({
      text: 'Look for a third wife',
      done: null
    });

    await api.deleteReminder({ id: onPerson.id });
    expect(await api.reminders()).toHaveLength(2);
    expect(await failure(api.deleteReminder({ id: onPerson.id }))).toBe(
      'reminder not found'
    );
    expect(await failure(api.remind({ text: ' ', on: { personId: 3 } }))).toBe(
      'A Reminder needs some text.'
    );
    expect(
      await failure(api.remind({ text: 'Who?', on: { personId: 99 } }))
    ).toBe('person not found');
  });

  test("a Citation made to support one of its person's Facts, and no longer", async () => {
    const blank = { date: '', place: '', address: '', value: '', type: '' };
    const fact = { ...blank, tag: 'BIRT', familyId: null, date: '1761' };
    const factId = await api.addFact({ personId: 1, fact });
    const on = await api.support({ citationId: 1, factId, on: true });
    expect(on.supports).toEqual([factId]);
    const off = await api.support({ citationId: 1, factId, on: false });
    expect(off.supports).toEqual([]);
  });

  test("a person's Facts, added, changed and deleted, and a marriage", async () => {
    const blank = { date: '', place: '', address: '', value: '', type: '' };
    const birth = await api.addFact({
      personId: 3,
      fact: {
        ...blank,
        tag: 'BIRT',
        familyId: null,
        date: '3.3.1761'
      }
    });
    await api.editFact({
      personId: 3,
      factId: birth,
      fields: { ...blank, date: '4.3.1761', place: 'Juva' }
    });
    expect((await api.person({ personId: 3 })).facts).toMatchObject([
      { id: birth, tag: 'BIRT', date: '4 MAR 1761', place: 'Juva' }
    ]);
    const marriage = await api.addFact({
      personId: 2,
      fact: {
        ...blank,
        tag: 'MARR',
        familyId: 1,
        date: '1760'
      }
    });
    expect((await api.person({ personId: 1 })).facts).toMatchObject([
      { id: marriage, familyId: 1, spouse: 'Maria Esimerkki' }
    ]);
    expect(await api.places()).toEqual(['Juva']);
    await api.deleteFact({ personId: 3, factId: birth });
    expect((await api.person({ personId: 3 })).facts).toEqual([]);
    expect(await failure(api.deleteFact({ personId: 3, factId: birth }))).toBe(
      'fact not found'
    );
    expect(
      await failure(
        api.addFact({
          personId: 3,
          fact: { ...blank, tag: 'BIRT', familyId: null, date: 'x' }
        })
      )
    ).toStartWith('Write the date like this:');
    expect(
      await failure(
        api.addFact({
          personId: 99,
          fact: { ...blank, tag: 'BIRT', familyId: null }
        })
      )
    ).toBe('person not found');
    const did = (await api.changes()).map((c) => c.what);
    expect(did).toMatchObject([
      { kind: 'fact', did: 'delete' },
      { kind: 'fact', did: 'add', tag: 'MARR' },
      { kind: 'fact', did: 'edit', was: '3.3.1761', now: '4.3.1761 · Juva' },
      { kind: 'fact', did: 'add', tag: 'BIRT' }
    ]);
  });

  test("a person's notes and a note of a Fact, added, changed and deleted", async () => {
    const blank = { date: '', place: '', address: '', value: '', type: '' };
    const birth = await api.addFact({
      personId: 3,
      fact: { ...blank, tag: 'BIRT', familyId: null }
    });
    const own = await api.addNote({
      personId: 3,
      factId: null,
      text: 'Lehdessä'
    });
    const ofBirth = await api.addNote({
      personId: 3,
      factId: birth,
      text: 'Kotona'
    });
    await api.editNote({ personId: 3, noteId: ofBirth, text: 'Pappilassa' });
    expect((await api.person({ personId: 3 })).notes).toEqual([
      { id: own, factId: null, text: 'Lehdessä', shared: false },
      { id: ofBirth, factId: birth, text: 'Pappilassa', shared: false }
    ]);
    await api.deleteNote({ personId: 3, noteId: own });
    expect((await api.person({ personId: 3 })).notes).toHaveLength(1);
    expect(await failure(api.deleteNote({ personId: 3, noteId: own }))).toBe(
      'note not found'
    );
    expect(
      await failure(api.addNote({ personId: 3, factId: null, text: ' ' }))
    ).toBe('A note needs some text.');
    expect(
      await failure(api.editNote({ personId: 1, noteId: ofBirth, text: 'x' }))
    ).toBe('note not found');
    const did = (await api.changes()).map((c) => c.what);
    expect(did.slice(0, 3)).toMatchObject([
      { kind: 'note', did: 'delete', tag: null },
      {
        kind: 'note',
        did: 'edit',
        tag: 'BIRT',
        was: 'Kotona',
        now: 'Pappilassa'
      },
      { kind: 'note', did: 'add', tag: 'BIRT' }
    ]);
  });

  test('the Changes, cleared', async () => {
    const blank = { date: '', place: '', address: '', value: '', type: '' };
    await api.addFact({
      personId: 3,
      fact: { ...blank, tag: 'BIRT', familyId: null }
    });
    expect(await api.changes()).toHaveLength(1);
    await api.clearChanges();
    expect(await api.changes()).toEqual([]);
  });

  test('a Photo added from disk, served, and deleted', async () => {
    const file = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'Talo.jpg', {
      type: 'image/jpeg'
    });
    const added = await api.addPhoto(file);
    expect(added).toMatchObject({ already: false, photo: { people: [] } });
    expect(await api.addPhoto(file)).toEqual({ ...added, already: true });
    const photoId = added.photo.id;
    const tagged = await api.tag({ photoId, personId: 1, box: BOX });
    expect(tagged.people).toEqual([{ personId: 1, box: BOX }]);
    const portrait = await api.choosePortrait({ photoId, personId: 1 });
    expect(portrait.people).toEqual(tagged.people);
    expect((await api.untag({ photoId, personId: 1 })).people).toEqual([]);
    expect(await status(api.mediaUrl(added.photo.path))).toBe(200);
    expect(await status(api.photoThumbUrl(added.photo.path))).toBe(200);
    const { on } = await api.remind({ text: 'Who?', on: { photoId } });
    expect(on).toMatchObject({ kind: 'photo', photoId, title: null });
    expect(await failure(api.addPhoto(new File(['x'], 'kirje.txt')))).toBe(
      "kirje.txt isn't a picture"
    );
    await api.deletePhoto({ photoId });
    expect(await api.photos()).toEqual([]);
    expect(await api.reminders()).toEqual([]);
    expect(await status(api.mediaUrl(added.photo.path))).toBe(404);
    expect(await failure(api.deletePhoto({ photoId }))).toBe('photo not found');
    expect((await api.changes()).map((c) => c.what)).toMatchObject([
      { kind: 'photo', did: 'delete', photo: 'Talo.jpg', people: 0 },
      { kind: 'untag', photo: 'Talo.jpg' },
      { kind: 'portrait', photo: 'Talo.jpg' },
      { kind: 'tag', photo: 'Talo.jpg', moved: false },
      { kind: 'photo', did: 'add', photo: 'Talo.jpg' }
    ]);
  });

  test('the Origin of a Photo set, listed and taken away', async () => {
    const file = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'Talo.jpg', {
      type: 'image/jpeg'
    });
    const { photo } = await api.addPhoto(file);
    const photoIds = [photo.id];
    const [set] = await api.setOrigin({ photoIds, origin: ' Sedän kuvat ' });
    expect(set).toMatchObject({ id: photo.id, origin: 'Sedän kuvat' });
    expect(await api.origins()).toEqual(['Sedän kuvat']);
    const [cleared] = await api.setOrigin({ photoIds, origin: '' });
    expect(cleared!.origin).toBeNull();
    expect(await api.origins()).toEqual([]);
    expect(await failure(api.setOrigin({ photoIds: [999], origin: 'X' }))).toBe(
      'That photo no longer exists.'
    );
    expect((await api.changes()).map((c) => c.what)).toMatchObject([
      { kind: 'photo', did: 'origin', was: 'Sedän kuvat', now: null },
      // The first Origin of a new Photo goes into its add.
      { kind: 'photo', did: 'add', origin: 'Sedän kuvat' }
    ]);
  });

  test('the title and the description of a Photo set and cleared', async () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff]);
    const file = new File([jpeg], 'Sauna.jpg', { type: 'image/jpeg' });
    const photoId = (await api.addPhoto(file)).photo.id;
    const title = 'Sauna kesällä 1950';
    const description = 'Mummolan rantasauna.';
    expect(
      await api.describePhoto({
        photoId,
        title: ' Sauna  kesällä\n1950 ',
        description: ` ${description} \n`
      })
    ).toMatchObject({ id: photoId, title, description });
    const none = { title: null, description: null };
    const cleared = { photoId, title: '', description: '  ' };
    expect(await api.describePhoto(cleared)).toMatchObject(none);
    const gone = { photoId: 999, title: 'X', description: null };
    expect(await failure(api.describePhoto(gone))).toBe(
      'That photo no longer exists.'
    );
    expect((await api.changes()).map((c) => c.what)).toMatchObject([
      { kind: 'photo', did: 'description', was: description, now: null },
      { kind: 'photo', did: 'title', was: title, now: null },
      { kind: 'photo', did: 'description', was: null, now: description },
      { kind: 'photo', did: 'title', was: null, now: title },
      { kind: 'photo', did: 'add', photo: 'Sauna.jpg' }
    ]);
  });

  test("a Volume's Images and archive, and its citations", async () => {
    const volume = await api.volume({ volumeId: VOLUME });
    expect(volume.images).toHaveLength(IMAGES);
    expect(volume).toHaveProperty('archive');
    const rows = await api.volumeCitations({ volumeId: VOLUME });
    expect(rows.map((r) => r.personId)).toEqual([1]);
  });

  test('the URLs it builds are served', async () => {
    expect(await status(api.imageUrl(VOLUME, 2, 0))).toBe(200);
    expect(api.imageUrl(VOLUME, 2, 3)).toEndWith('/images/2?retry=3');
    expect(await status(api.imageUrl(VOLUME, 2, 3))).toBe(200);
    expect(await status(api.thumbUrl(VOLUME, 2))).toBe(200);
    expect(await status(api.mediaUrl('photo.jpg'))).toBe(200);
    // After a switch to a new scan, the Images of a Volume are at new URLs.
    const before = api.imageUrl(VOLUME, 2, 0);
    await api.switchFilming({ volumeId: VOLUME, volume: 'Volume' });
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
    await api.forgetConversation({ id });
    // The call uses only POST, as every operation does.
    expect(await status(`${ORIGIN}/d/juva/api/forgetConversation`)).toBe(405);
  });
});

describe('failing', () => {
  test("says why in the server's words", async () => {
    expect(await failure(api.person({ personId: 99 }))).toBe(
      'person not found'
    );
    expect(await failure(api.convert({ citationId: 9, at: AT }))).toBe(
      'citation not found'
    );
  });

  test('says when Astia fails', async () => {
    ({ api, serve } = served!.servedOver(memoryAstia({}, { down: true })));
    expect(await failure(api.volume({ volumeId: VOLUME }))).toBe(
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
    expect(
      await failure(broken.personLinks({ personId: 1 }).next())
    ).toBeInstanceOf(SyntaxError);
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
    expect(await failure(cut.personLinks({ personId: 1 }).next())).toBe(
      NOT_RESPONDING
    );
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
    const lines = api.personLinks({ personId: 1 }, abort.signal);
    expect((await lines.next()).done).toBe(false);
    abort.abort(reason);
    expect(await failure(lines.next())).toBe(reason);
  });

  test('before a call is answered, too', async () => {
    const reason = new Error('superseded');
    const lines = api.personLinks({ personId: 1 }, AbortSignal.abort(reason));
    expect(await failure(lines.next())).toBe(reason);
  });
});

// The operations that other files call on the served dataset.
const ELSEWHERE = new Set<string>(Object.values(ASKED_ELSEWHERE).flat());

// The server gets at least one call of each operation, here or in one of the
// files of contract-coverage.ts. This test runs last, after all other tests
// here.
describe('every operation', () => {
  test('is asked of the server', () => {
    const missing = Object.keys(OPERATIONS).filter(
      (name) => !tally.asked.has(name) && !ELSEWHERE.has(name)
    );
    expect(missing).toEqual([]);
  });
});
