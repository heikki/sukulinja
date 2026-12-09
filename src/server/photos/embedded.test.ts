import { expect, test } from 'bun:test';

import { embeddedDetails } from './embedded';

const text = new TextEncoder();

// A JPEG segment: its marker and its length, then the data.
function segment(marker: number, data: Uint8Array) {
  const head = [0xff, marker, (data.length + 2) >> 8, (data.length + 2) & 0xff];
  return new Uint8Array([...head, ...data]);
}

// An XMP packet as Apple Photos writes it.
function xmp(fields: string) {
  return `<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF
 xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/">
${fields}
</rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>`;
}

function alt(field: string, ...items: string[]) {
  return `<dc:${field}><rdf:Alt>${items.join('')}</rdf:Alt></dc:${field}>`;
}

function xmpSegment(fields: string) {
  return segment(
    0xe1,
    text.encode(`http://ns.adobe.com/xap/1.0/\0${xmp(fields)}`)
  );
}

// An EXIF block with ImageDescription in IFD0, big-endian.
function exifSegment(description: string) {
  const value = [...text.encode(description), 0];
  const tiff = [
    ...[0x4d, 0x4d, 0, 42, 0, 0, 0, 8],
    ...[0, 1],
    ...[0x01, 0x0e, 0, 2, 0, 0, 0, value.length, 0, 0, 0, 26],
    ...[0, 0, 0, 0],
    ...value
  ];
  return segment(0xe1, new Uint8Array([...text.encode('Exif\0\0'), ...tiff]));
}

function jpeg(...segments: Uint8Array[]) {
  const sos = new Uint8Array([0xff, 0xda, 0, 2, 1, 2, 3, 0xff, 0xd9]);
  return new Uint8Array([
    0xff,
    0xd8,
    ...segments.flatMap((s) => [...s]),
    ...sos
  ]);
}

test('reads the title and the description that Apple Photos writes', () => {
  const file = jpeg(
    exifSegment('Tämän pitäisi olla kuvateksti'),
    xmpSegment(
      alt('title', '<rdf:li xml:lang="x-default">Onko tämä otsikko?</rdf:li>') +
        alt(
          'description',
          '<rdf:li xml:lang="x-default">Tämän pitäisi olla kuvateksti</rdf:li>'
        )
    )
  );
  expect(embeddedDetails(file)).toEqual({
    title: 'Onko tämä otsikko?',
    description: 'Tämän pitäisi olla kuvateksti'
  });
});

test('a file with no fields gives nothing', () => {
  expect(embeddedDetails(jpeg())).toEqual({ title: null, description: null });
  expect(embeddedDetails(new Uint8Array([1, 2, 3]))).toEqual({
    title: null,
    description: null
  });
});

test('takes the x-default text, else the first one', () => {
  const file = jpeg(
    xmpSegment(
      alt(
        'title',
        '<rdf:li xml:lang="fi">Mummola</rdf:li>',
        '<rdf:li xml:lang="x-default">Grandma&apos;s &amp; house</rdf:li>'
      ) + alt('description', '<rdf:li xml:lang="fi">Kesä &#228;</rdf:li>')
    )
  );
  expect(embeddedDetails(file)).toEqual({
    title: "Grandma's & house",
    description: 'Kesä ä'
  });
});

test('puts a title of many lines on one line', () => {
  const file = jpeg(
    xmpSegment(
      alt('title', '<rdf:li xml:lang="x-default">Kesä\n 1950</rdf:li>')
    )
  );
  expect(embeddedDetails(file).title).toBe('Kesä 1950');
});

test('uses ImageDescription when the XMP has no description', () => {
  expect(embeddedDetails(jpeg(exifSegment('Testi')))).toEqual({
    title: null,
    description: 'Testi'
  });
});

test('ignores the texts that cameras write and empty texts', () => {
  expect(embeddedDetails(jpeg(exifSegment('OLYMPUS DIGITAL CAMERA')))).toEqual({
    title: null,
    description: null
  });
  expect(embeddedDetails(jpeg(exifSegment('          ')))).toEqual({
    title: null,
    description: null
  });
});

test('finds the XMP in a file of another format', () => {
  const png = new Uint8Array([
    0x89,
    ...text.encode('PNG\r\n\u001a\n'),
    ...text.encode(xmp(alt('title', '<rdf:li>Häät</rdf:li>')))
  ]);
  expect(embeddedDetails(png)).toEqual({ title: 'Häät', description: null });
});
