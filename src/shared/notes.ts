// The text of a note is plain text, or HTML as MyHeritage writes it. This
// module reads both into lines of parts. The app shows the lines, and the form
// edits them as plain text. No HTML of a note goes into the page as HTML.
//
// - HTML: each <p> and <li> starts a line, and <br> starts a line. <strong> and
//   <b> make a part bold. <a href> makes a part a link. Other tags give
//   nothing. A line break in the HTML is a space.
// - Plain text: each line of the text is a line.
// - In both, a web address in the text becomes a link.

export interface NotePart {
  text: string;
  bold: boolean;
  // The address of a link, or null for no link.
  href: string | null;
}

export interface NoteLine {
  // An item of a list (<li>).
  item: boolean;
  parts: NotePart[];
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00a0',
  auml: 'ä',
  Auml: 'Ä',
  ouml: 'ö',
  Ouml: 'Ö',
  aring: 'å',
  Aring: 'Å',
  uuml: 'ü',
  Uuml: 'Ü',
  eacute: 'é'
};

// The longest words that a Change keeps of a note.
const WORDS_MAX = 80;

const TAG = /<(?<closing>\/?)(?<name>[a-z][a-z0-9]*)\b(?<attributes>[^>]*)>/gi;
const URL = /https?:\/\/[^\s<>"]+/g;
// A web address does not end with these marks. They end the sentence.
const URL_END = /[.,;:!?)\]'"]+$/;

function decoded(text: string) {
  return text.replaceAll(
    /&(?<name>#x?[0-9a-f]+|[a-z]+);/gi,
    (all, name: string) => {
      if (name.startsWith('#')) {
        const hex = name[1] === 'x' || name[1] === 'X';
        const code = Number.parseInt(name.slice(hex ? 2 : 1), hex ? 16 : 10);
        return Number.isNaN(code) || code > 0x10ffff
          ? all
          : String.fromCodePoint(code);
      }
      return ENTITIES[name] ?? ENTITIES[name.toLowerCase()] ?? all;
    }
  );
}

// Only a link to the web stays a link.
function hrefOf(attributes: string) {
  const m = /\bhref\s*=\s*(?<value>"[^"]*"|'[^']*'|[^\s>]+)/i.exec(attributes);
  const value = m?.groups?.value?.replace(/^["']|["']$/g, '');
  if (value === undefined) return null;
  const href = decoded(value).trim();
  return /^https?:\/\//i.test(href) ? href : null;
}

// A note is HTML when it starts with a tag. So a plain note can name a tag,
// and a plain note from the form stays plain.
export function isHtmlNote(text: string) {
  return /^\s*<(?:p|a|strong|b|ul|ol|li|br|em|i|div|span)\b[^>]*>/i.test(text);
}

// Splits the text of a part at its web addresses. A part that is a link
// already stays as it is.
function linked(part: NotePart): NotePart[] {
  if (part.href !== null) return [part];
  const parts: NotePart[] = [];
  let from = 0;
  for (const m of part.text.matchAll(URL)) {
    const href = m[0].replace(URL_END, '');
    if (m.index > from) {
      parts.push({ ...part, text: part.text.slice(from, m.index) });
    }
    parts.push({ ...part, text: href, href });
    from = m.index + href.length;
  }
  if (from < part.text.length) {
    parts.push({ ...part, text: part.text.slice(from) });
  }
  return parts;
}

// A plain text, with its web addresses as links. The parts keep the newlines
// of the text.
export function linkedParts(text: string): NotePart[] {
  return linked({ text, bold: false, href: null });
}

// Joins the parts of a line that look the same, and trims the line.
function tidy(line: NoteLine): NoteLine {
  const parts: NotePart[] = [];
  for (const part of line.parts) {
    const last = parts.at(-1);
    if (last?.bold === part.bold && last.href === part.href) {
      last.text += part.text;
    } else {
      parts.push({ ...part });
    }
  }
  const first = parts[0];
  if (first !== undefined) first.text = first.text.trimStart();
  const end = parts.at(-1);
  if (end !== undefined) end.text = end.text.trimEnd();
  return {
    item: line.item,
    parts: parts.filter((p) => p.text !== '').flatMap(linked)
  };
}

// Reads the HTML one tag at a time. A <p>, <div>, list or <br> ends the line,
// and an <li> starts an item.
class HtmlReader {
  readonly lines: NoteLine[] = [];
  private line: NoteLine = { item: false, parts: [] };
  private bold = 0;
  private href: string | null = null;

  end(item = false) {
    this.lines.push(this.line);
    this.line = { item, parts: [] };
  }

  text(raw: string) {
    const t = decoded(raw.replaceAll(/\s+/g, ' '));
    if (t === '') return;
    this.line.parts.push({ text: t, bold: this.bold > 0, href: this.href });
  }

  tag(name: string, closing: boolean, attributes: string) {
    switch (name) {
      case 'p':
      case 'div':
      case 'ul':
      case 'ol':
        this.end();
        break;
      case 'li':
        this.end(!closing);
        break;
      case 'br':
        this.end(this.line.item);
        break;
      case 'strong':
      case 'b':
        this.bold = Math.max(0, this.bold + (closing ? -1 : 1));
        break;
      case 'a':
        this.href = closing ? null : hrefOf(attributes);
        break;
      default:
    }
  }
}

function htmlLines(text: string): NoteLine[] {
  const reader = new HtmlReader();
  let from = 0;
  for (const m of text.matchAll(TAG)) {
    reader.text(text.slice(from, m.index));
    from = m.index + m[0].length;
    const { closing, name, attributes } = m.groups!;
    reader.tag(name!.toLowerCase(), closing === '/', attributes ?? '');
  }
  reader.text(text.slice(from));
  reader.end();
  const { lines } = reader;
  // An empty line from the end of one tag and the start of the next goes. An
  // empty <p> between two lines stays as a gap.
  const kept = lines
    .map(tidy)
    .filter((l, i) => l.parts.length > 0 || isGap(lines[i]!));
  return trimmed(kept);
}

// Only a line with a no-break space (<p>&nbsp;</p>) is a gap on purpose. The
// other empty lines come from the line breaks between the tags.
function isGap(line: NoteLine) {
  return line.parts.some((p) => p.text.includes('\u00a0'));
}

// No gap at the start or at the end.
function trimmed(lines: NoteLine[]) {
  let start = 0;
  let stop = lines.length;
  while (start < stop && lines[start]!.parts.length === 0) start++;
  while (stop > start && lines[stop - 1]!.parts.length === 0) stop--;
  return lines.slice(start, stop);
}

function plainLines(text: string): NoteLine[] {
  return trimmed(
    text
      .split(/\r?\n/)
      .map((t) =>
        tidy({ item: false, parts: [{ text: t, bold: false, href: null }] })
      )
  );
}

export function noteLines(text: string): NoteLine[] {
  return isHtmlNote(text) ? htmlLines(text) : plainLines(text);
}

// A link with its address as its text is the address. Another link gives its
// text and then its address in brackets.
function partText(p: NotePart) {
  if (p.href === null || p.text.trim() === p.href) return p.text;
  return `${p.text} (${p.href})`;
}

// The note as plain text for the form. A list item starts with "- ". So a
// saved note is plain text, and its web addresses stay links.
export function noteEditText(text: string) {
  if (!isHtmlNote(text)) return text;
  return noteLines(text)
    .map((l) => (l.item ? '- ' : '') + l.parts.map(partText).join(''))
    .join('\n');
}

// The plain text of a note, on one line.
export function notePlain(text: string) {
  return noteLines(text)
    .map((l) => l.parts.map((p) => p.text).join(''))
    .join(' ')
    .replaceAll(/\s+/g, ' ')
    .trim();
}

// The start of the plain text, with "…" when the text is longer.
export function noteWords(text: string) {
  const plain = notePlain(text);
  return plain.length <= WORDS_MAX
    ? plain
    : `${plain.slice(0, WORDS_MAX - 1).trimEnd()}…`;
}
