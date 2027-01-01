// The text of a page of SSHY. The pages are in UTF-8, but a page can also have
// some bytes in windows-1252. Then the whole page does not decode as UTF-8. A
// page can also have names that SSHY itself decoded in the wrong way.

const WINDOWS_1252 = new TextDecoder('windows-1252');

// The characters of the bytes from 0x80, in order.
const HIGH = WINDOWS_1252.decode(
  Uint8Array.from({ length: 0x80 }, (_, i) => 0x80 + i)
);

const NEXT = `[${HIGH.slice(0, 0x40)}]`;
// The UTF-8 bytes of one character, as windows-1252 reads them: "Ã¤" for "ä",
// and "â€“" for a dash. The names at SSHY never have "Ã", "Â" or "â€", so correct
// text does not change.
const WRONG = new RegExp(`[ÂÃ]${NEXT}|â€${NEXT}`, 'gu');

// Corrects each character of UTF-8 that was read as windows-1252.
export function corrected(text: string) {
  return text.replaceAll(WRONG, (wrong) =>
    new TextDecoder().decode(
      Uint8Array.from(wrong, (c) => 0x80 + HIGH.indexOf(c))
    )
  );
}

export function decoded(bytes: Uint8Array) {
  try {
    return corrected(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    return corrected(WINDOWS_1252.decode(bytes));
  }
}
