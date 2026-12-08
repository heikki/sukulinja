import { expect, test } from 'bun:test';

import { linkedParts, noteEditText, noteLines, noteWords } from './notes';

const CLIPPING =
  '<p><strong>Uutinen Maakansassa 09.10.1913</strong></p>\n' +
  '<p>"Nainen pudonnut 4:st&auml; kerroksesta."</p>\n' +
  '<p><a href="https://digi.kansalliskirjasto.fi/sanomalehti/binding/1269444?page=3">https://digi.kansalliskirjasto.fi/sanomalehti/binding/1269444?page=3</a></p>';

const LIST =
  '<p><strong>Sotap&auml;iv&auml;kirjat</strong></p>\n<ul>\n' +
  '<li><a href="https://astia.narc.fi/uusiastia/viewer/?fileId=1&amp;aineistoId=2" target="_blank" rel="noopener">JR 49, 14.6.1944</a></li>\n' +
  '<li>Toinen</li>\n</ul>';

test('a clipping in HTML gives a bold heading, the text and a link', () => {
  const url =
    'https://digi.kansalliskirjasto.fi/sanomalehti/binding/1269444?page=3';
  expect(noteLines(CLIPPING)).toEqual([
    {
      item: false,
      parts: [
        { text: 'Uutinen Maakansassa 09.10.1913', bold: true, href: null }
      ]
    },
    {
      item: false,
      parts: [
        {
          text: '"Nainen pudonnut 4:stä kerroksesta."',
          bold: false,
          href: null
        }
      ]
    },
    { item: false, parts: [{ text: url, bold: false, href: url }] }
  ]);
});

test('a list gives its items, and a link keeps its own text', () => {
  const lines = noteLines(LIST);
  expect(lines.map((l) => l.item)).toEqual([false, true, true]);
  expect(lines[1]!.parts).toEqual([
    {
      text: 'JR 49, 14.6.1944',
      bold: false,
      href: 'https://astia.narc.fi/uusiastia/viewer/?fileId=1&aineistoId=2'
    }
  ]);
});

test('an empty paragraph with a no-break space stays as a gap', () => {
  const lines = noteLines('<p>Yksi</p>\n<p>&nbsp;</p>\n<p>Kaksi</p>');
  expect(lines.map((l) => l.parts.map((p) => p.text).join(''))).toEqual([
    'Yksi',
    '',
    'Kaksi'
  ]);
});

test('a link with a space before its address gives the address', () => {
  const lines = noteLines(
    '<p><a href="https://digi.kansalliskirjasto.fi/x?page=3">&nbsp;https://digi.kansalliskirjasto.fi/x?page=3</a></p>'
  );
  expect(lines[0]!.parts[0]!.text).toBe(
    'https://digi.kansalliskirjasto.fi/x?page=3'
  );
});

test('a plain note gives its lines, and its web addresses become links', () => {
  expect(
    noteLines(
      'Kastettu, katso http://hiski.genealogia.fi/hiski/7s5s6f?fi+0332.\nToinen rivi'
    )
  ).toEqual([
    {
      item: false,
      parts: [
        { text: 'Kastettu, katso ', bold: false, href: null },
        {
          text: 'http://hiski.genealogia.fi/hiski/7s5s6f?fi+0332',
          bold: false,
          href: 'http://hiski.genealogia.fi/hiski/7s5s6f?fi+0332'
        },
        { text: '.', bold: false, href: null }
      ]
    },
    {
      item: false,
      parts: [{ text: 'Toinen rivi', bold: false, href: null }]
    }
  ]);
});

test('a link to a page that is not on the web gives only its text', () => {
  expect(noteLines('<p><a href="javascript:alert(1)">Klikkaa</a></p>')).toEqual(
    [{ item: false, parts: [{ text: 'Klikkaa', bold: false, href: null }] }]
  );
});

test('the form edits an HTML note as plain text', () => {
  expect(noteEditText(LIST)).toBe(
    'Sotapäiväkirjat\n' +
      '- JR 49, 14.6.1944 (https://astia.narc.fi/uusiastia/viewer/?fileId=1&aineistoId=2)\n' +
      '- Toinen'
  );
  expect(noteEditText('Puoliso: Hilma\nRivi 2')).toBe('Puoliso: Hilma\nRivi 2');
});

test('a Change keeps the start of the plain text', () => {
  expect(noteWords(CLIPPING)).toStartWith(
    'Uutinen Maakansassa 09.10.1913 "Nainen pudonnut 4:stä'
  );
  expect(noteWords(CLIPPING)).toHaveLength(80);
  expect(noteWords(CLIPPING)).toEndWith('…');
  expect(noteWords('St.Michels Vehmais 11')).toBe('St.Michels Vehmais 11');
});

test('a plain note can name a tag, and an unknown character stays as written', () => {
  expect(noteEditText('Use <b> for bold')).toBe('Use <b> for bold');
  expect(noteLines('Use <b> for bold')[0]!.parts).toEqual([
    { text: 'Use <b> for bold', bold: false, href: null }
  ]);
  expect(noteWords('<p>A &#99999999; B</p>')).toBe('A &#99999999; B');
});

test('a plain text keeps its newlines, and its web addresses become links', () => {
  expect(linkedParts('Read\nhttps://example.org/a, then <b>.')).toEqual([
    { text: 'Read\n', bold: false, href: null },
    {
      text: 'https://example.org/a',
      bold: false,
      href: 'https://example.org/a'
    },
    { text: ', then <b>.', bold: false, href: null }
  ]);
});
