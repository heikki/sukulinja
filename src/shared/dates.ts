const MONTHS = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ');

function dayMonthYear(day: number | null, month: number | null, year: string) {
  if (month === null) return year;
  return day === null ? `${month}/${year}` : `${day}.${month}.${year}`;
}

export function isoDate(date: string) {
  const [year = '', month, day] = date.split('-');
  return dayMonthYear(
    day === undefined ? null : Number(day),
    month === undefined ? null : Number(month),
    year
  );
}

// Reads a GEDCOM date: "[day] [month] year", for example "3 MAR 1761". The
// result is null for other text, for example a date of another calendar.
function gedcomDay(text: string) {
  const m =
    /^(?:(?:(?<day>\d{1,2}) )?(?<name>[A-Z]{3}) )?(?<year>\d{3,4})$/.exec(text);
  if (m?.groups === undefined) return null;
  const { day, name, year = '' } = m.groups;
  if (name === undefined) return year;
  const month = MONTHS.indexOf(name) + 1;
  if (month === 0) return null;
  return dayMonthYear(day === undefined ? null : Number(day), month, year);
}

const QUALIFIED: Array<[RegExp, (a: string, b: string) => string]> = [
  [/^BET (?<a>.+) AND (?<b>.+)$/, (a, b) => `${a}–${b}`],
  [/^FROM (?<a>.+) TO (?<b>.+)$/, (a, b) => `${a}–${b}`],
  [/^FROM (?<a>.+)$/, (a) => `${a}–`],
  [/^TO (?<a>.+)$/, (a) => `–${a}`],
  [/^ABT (?<a>.+)$/, (a) => `n. ${a}`],
  [/^CAL (?<a>.+)$/, (a) => `n. ${a}`],
  [/^EST (?<a>.+)$/, (a) => `n. ${a}`],
  [/^BEF (?<a>.+)$/, (a) => `ennen ${a}`],
  [/^AFT (?<a>.+)$/, (a) => `${a} jälkeen`]
];

// "BET 1867 AND 1879" becomes "1867–1879", and "ABT 1850" becomes "n. 1850". A
// date that the function cannot read stays as recorded.
export function gedcomDate(text: string) {
  const date = text.trim().toUpperCase();
  for (const [re, write] of QUALIFIED) {
    const groups = re.exec(date)?.groups;
    if (groups === undefined) continue;
    const a = gedcomDay(groups.a ?? '');
    const b = groups.b === undefined ? '' : gedcomDay(groups.b);
    return a === null || b === null ? text : write(a, b);
  }
  return gedcomDay(date) ?? text;
}

// "3.3.1761" becomes "3 MAR 1761", and "3/1761" becomes "MAR 1761". The result
// is null for other text, or for a day that is not in the calendar.
function typedDay(text: string) {
  const m =
    /^(?:(?:(?<day>\d{1,2})\.)?(?<month>\d{1,2})[./])?(?<year>\d{3,4})$/.exec(
      text
    );
  if (m?.groups === undefined) return null;
  const { day, month, year = '' } = m.groups;
  if (month === undefined) return year;
  const name = MONTHS[Number(month) - 1];
  if (name === undefined) return null;
  if (day === undefined) return `${name} ${year}`;
  const days = new Date(Date.UTC(Number(year), Number(month), 0)).getUTCDate();
  if (Number(day) < 1 || Number(day) > days) return null;
  return `${Number(day)} ${name} ${year}`;
}

const TYPED: Array<[RegExp, (a: string, b: string) => string]> = [
  [/^(?<a>[^–-]+?)\s*[–-]\s*(?<b>[^–-]+)$/, (a, b) => `BET ${a} AND ${b}`],
  [/^(?<a>[^–-]+?)\s*[–-]$/, (a) => `FROM ${a}`],
  [/^[–-]\s*(?<a>[^–-]+)$/, (a) => `TO ${a}`],
  [/^n\.\s*(?<a>.+)$/i, (a) => `ABT ${a}`],
  [/^ennen\s+(?<a>.+)$/i, (a) => `BEF ${a}`],
  [/^(?<a>.+?)\s+jälkeen$/i, (a) => `AFT ${a}`]
];

// Writes a typed date in the GEDCOM 7 form. The typed date has the form that
// the panel shows: "3.3.1761", "3/1761", "1761", "n. 1761", "ennen 1761", "1761
// jälkeen", "1870–1879" (also with a hyphen), "1870–" and "–1879". The result
// is null for other text. A span becomes a range ("BET … AND …"), because that
// form is more common.
export function typedDate(text: string) {
  const date = text.trim().replaceAll(/\s+/g, ' ');
  for (const [re, write] of TYPED) {
    const groups = re.exec(date)?.groups;
    if (groups === undefined) continue;
    const a = typedDay(groups.a ?? '');
    const b = groups.b === undefined ? '' : typedDay(groups.b);
    return a === null || b === null ? null : write(a, b);
  }
  return typedDay(date);
}

// An error message shows them when typedDate cannot read a date.
export const TYPED_DATE_FORMS =
  '3.3.1761, 3/1761, 1761, n. 1761, ennen 1761, 1761 jälkeen, 1870–1879';

// The date to store from a typed date. When the typed text is the same as the
// panel shows, the stored date stays. So a date of another calendar, or a
// span, stays after an edit of another field. Else the function reads the typed
// text. An empty text clears the date.
export function storedDate(
  typed: string,
  stored: string | null
): { ok: string | null } | { rejected: string } {
  const text = typed.trim();
  if (text === '') return { ok: null };
  if (stored !== null && text === gedcomDate(stored)) return { ok: stored };
  const date = typedDate(text);
  return date === null
    ? { rejected: `Write the date like this: ${TYPED_DATE_FORMS}.` }
    : { ok: date };
}

// The number is the first day of the date: "BET 1867 AND 1879" gives 1867. A
// missing month or day sorts before all others. The result is null when the
// date has no year.
export function dateOrder(text: string) {
  const m =
    /(?:^|\s)(?:(?<day>\d{1,2}) )?(?:(?<name>[A-Z]{3}) )?(?<year>\d{3,4})(?:\s|$)/.exec(
      text.trim().toUpperCase()
    );
  if (m?.groups === undefined) return null;
  const { day = '0', name, year = '' } = m.groups;
  const month = name === undefined ? 0 : MONTHS.indexOf(name) + 1;
  return Number(year) * 10000 + month * 100 + Number(day);
}

// The first and the last possible day of a GEDCOM date, as dateOrder numbers.
//
// - "1761" is all of 1761. "MAR 1761" is March. "3 MAR 1761" is that day.
// - "ABT 1761" (also CAL, EST) is 1761.
// - "BET 1760 AND 1762" (also FROM … TO) is from the first to the last.
// - "BEF 1761" (also TO) is any day up to 1761. "AFT 1761" (also FROM) is any
//   day after it.
//
// The result is null when the function cannot read the date.
export function dateSpan(text: string): [number, number] | null {
  const date = text.trim().toUpperCase();
  return spanOfTwo(date) ?? spanOfOne(date);
}

function spanOfTwo(date: string): [number, number] | null | undefined {
  const two = /^(?:BET (?<a>.+) AND|FROM (?<c>.+) TO) (?<b>.+)$/.exec(date);
  if (two?.groups === undefined) return undefined;
  const a = daySpan(two.groups.a ?? two.groups.c ?? '');
  const b = daySpan(two.groups.b ?? '');
  return a === null || b === null ? null : [a[0], b[1]];
}

function spanOfOne(date: string): [number, number] | null {
  const one = /^(?<q>ABT|CAL|EST|BEF|TO|AFT|FROM) (?<a>.+)$/.exec(date);
  if (one?.groups === undefined) return daySpan(date);
  const a = daySpan(one.groups.a ?? '');
  if (a === null) return null;
  const q = one.groups.q;
  if (q === 'BEF' || q === 'TO') return [-Infinity, a[1]];
  if (q === 'AFT' || q === 'FROM') return [a[0], Infinity];
  return a;
}

function daySpan(text: string): [number, number] | null {
  const m =
    /^(?:(?:(?<day>\d{1,2}) )?(?<name>[A-Z]{3}) )?(?<year>\d{3,4})$/.exec(text);
  if (m?.groups === undefined) return null;
  const { day, name, year = '' } = m.groups;
  const y = Number(year) * 10000;
  if (name === undefined) return [y + 101, y + 1231];
  const month = MONTHS.indexOf(name) + 1;
  if (month === 0) return null;
  const at = y + month * 100;
  return day === undefined
    ? [at + 1, at + 31]
    : [at + Number(day), at + Number(day)];
}

const FINNISH_MONTHS = [
  'tammi',
  'helmi',
  'maalis',
  'huhti',
  'touko',
  'kesä',
  'heinä',
  'elo',
  'syys',
  'loka',
  'marras',
  'joulu'
];

// The name sometimes has the "-kuu" ending. "29. Marras 1829" becomes
// "1829-11-29", "Marras 1829" becomes "1829-11", and "1829" stays "1829". The
// result is null when there is no year.
export function transcribedDate(text: string) {
  const m =
    /(?:(?<day>\d{1,2})\.\s*)?(?:(?<month>\p{L}+)\s+)?(?<year>1[5-9]\d\d)/u.exec(
      text
    )?.groups;
  if (m === undefined) return null;
  const word = m.month?.toLowerCase();
  const month = FINNISH_MONTHS.findIndex(
    (name) => word?.startsWith(name) === true
  );
  if (month < 0) return m.year!;
  const ym = `${m.year}-${String(month + 1).padStart(2, '0')}`;
  return m.day === undefined ? ym : `${ym}-${m.day.padStart(2, '0')}`;
}
