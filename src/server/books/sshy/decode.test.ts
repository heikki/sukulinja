import { expect, test } from 'bun:test';

import { corrected, decoded } from './decode';

const NAMES = 'Pieksämäki, Åbo, Öja – Ähtäri';

function utf8(text: string) {
  return new TextEncoder().encode(text);
}

test('reads a page in UTF-8, and a page in windows-1252', () => {
  expect(decoded(utf8(NAMES))).toBe(NAMES);
  const old = Uint8Array.from('Pieksämäki', (c) => c.charCodeAt(0));
  expect(decoded(old)).toBe('Pieksämäki');
});

test('reads a page in UTF-8 that has one byte of windows-1252', () => {
  const page = new Uint8Array([...utf8(NAMES), 0x20, 0xe4]);
  expect(decoded(page)).toBe(`${NAMES} ä`);
});

test('corrects names that were read in the wrong way', () => {
  const wrong = new TextDecoder('windows-1252').decode(utf8(NAMES));
  expect(wrong).toContain('PieksÃ¤mÃ¤ki');
  expect(corrected(wrong)).toBe(NAMES);
  expect(decoded(utf8(wrong))).toBe(NAMES);
});

test('does not change correct text', () => {
  const text = 'Ä–Ö, Å\u00a0–, Ö…, «Ä»';
  expect(decoded(utf8(text))).toBe(text);
});
