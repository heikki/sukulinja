// Reads the pages of the member site of SSHY: the list of parishes, the books
// of a parish, the index of a book, and the page of one Image. The pages are
// HTML tables. A row that the module cannot read is left out.

import { decodeEntities, stripTags, yearRange } from '@/server/common/text';
import type { Years } from '@/server/common/text';

export interface SshyParish {
  id: string;
  // "Haukivuori", or the Finnish and the Swedish name: "Juva - Jockas".
  name: string;
}

export interface SshyBook {
  id: string;
  images: number;
  // "lastenkirja", "syntyneet".
  kind: string;
  years: Years | null;
  // The film of the book ("MKO35-40"), or "AP" for photographs of the original
  // book.
  film: string;
  // The archival code of the book ("I Ab:7"). Some books have none.
  code: string;
}

// One Image in the index of a book, with its page numbers.
export interface SshyPage {
  image: number;
  pages: number[];
}

const ROW = /<tr\b[^>]*>(?<row>.*?)<\/tr>/gsu;
const CELL = /<td\b[^>]*>(?<cell>.*?)<\/td>/gsu;

function rowsOf(html: string) {
  return [...html.matchAll(ROW)].map((row) =>
    [...row.groups!.row!.matchAll(CELL)].map((cell) => cell.groups!.cell!)
  );
}

function textOf(html: string | undefined) {
  return decodeEntities(stripTags(html ?? ''))
    .replaceAll(/\s+/gu, ' ')
    .trim();
}

// The value of `key` in the address of the first link of the cell.
function linked(cell: string | undefined, key: string) {
  const href = /<a\b[^>]*\bhref="(?<href>[^"]*)"/u.exec(cell ?? '')?.groups
    ?.href;
  if (href === undefined) return null;
  const query = decodeEntities(href).split('?')[1] ?? '';
  const value = new URLSearchParams(query).get(key);
  return value !== null && /^\d+$/u.test(value) ? value : null;
}

export function parishesOf(html: string): SshyParish[] {
  return rowsOf(html).flatMap((cells) =>
    cells.flatMap((cell) => {
      const id = linked(cell, 'plid');
      return id === null ? [] : [{ id, name: textOf(cell) }];
    })
  );
}

// The columns are: Images, book, comment, checked, years, source, archival
// code, and the date when SSHY added the book.
export function booksOf(html: string): SshyBook[] {
  return rowsOf(html).flatMap((cells) => {
    const id = linked(cells[1], 'bid');
    if (id === null) return [];
    return [
      {
        id,
        images: Number(textOf(cells[0])),
        kind: textOf(cells[1]),
        years: yearRange(textOf(cells[4])),
        film: textOf(cells[5]),
        code: textOf(cells[6])
      }
    ];
  });
}

// The columns are: Image, pages ("48, 49"), and comment.
export function indexOf(html: string): SshyPage[] {
  return rowsOf(html).flatMap((cells) => {
    const image = linked(cells[0], 'pnum');
    if (image === null) return [];
    const pages = textOf(cells[1])
      .split(/\s*[,-]\s*/u)
      .filter((page) => /^\d+$/u.test(page))
      .map(Number);
    return [{ image: Number(image), pages }];
  });
}

// The address of the JPEG on the page of an Image, relative to that page. The
// result is null when the page has no Image.
export function imageSrcOf(html: string) {
  const tag = /<img\b[^>]*\bid="bookimage"[^>]*>/u.exec(html)?.[0];
  const src = /\bsrc="(?<src>[^"]+)"/u.exec(tag ?? '')?.groups?.src;
  return src === undefined ? null : decodeEntities(src);
}
