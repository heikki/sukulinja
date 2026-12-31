import { expect, test } from 'bun:test';

import { booksOf, imageSrcOf, indexOf, parishesOf } from './pages';

test('reads the parishes', () => {
  const html = `<table>
    <tr><th>Kirjoja</th><th>Paikka</th></tr>
    <tr><td><a name="E"> 38</a></td> <td class="left"><a href="?plid=1">Esimerkki</a></td> </tr>
    <tr><td> 4</td> <td class="left"><a href="?plid=12">Keksitty - P&aring;hittat</a></td> </tr>
  </table>`;
  expect(parishesOf(html)).toEqual([
    { id: '1', name: 'Esimerkki' },
    { id: '12', name: 'Keksitty - Påhittat' }
  ]);
});

test('reads the books of a parish, and leaves out the lines between them', () => {
  const html = `<table><tr><th>Kuvia</th><th>Kirja</th></tr>
    <tr class="hak1"><td colspan="6"><hr></td></tr>
    <tr class="hak2"><td>177</td><td><a href="?bid=100">lastenkirja</a></td><td></td><td></td><td><span style="white-space: nowrap;">1890-1899</span></td><td>MKO35-40</td><td>I Ab:7</td><td>22.07.11</td></tr>
    <tr class="hak1"><td>4</td><td><a href="?bid=101">syntyneet</a></td><td>Kuolleena syntyneet.</td><td></td><td><span>1891</span></td><td>MKO26</td><td></td><td>10.11.11</td></tr>
  </table>`;
  expect(booksOf(html)).toEqual([
    {
      id: '100',
      images: 177,
      kind: 'lastenkirja',
      years: { from: 1890, to: 1899 },
      film: 'MKO35-40',
      code: 'I Ab:7'
    },
    {
      id: '101',
      images: 4,
      kind: 'syntyneet',
      years: { from: 1891, to: 1891 },
      film: 'MKO26',
      code: ''
    }
  ]);
});

test('reads the page numbers in the index of a book', () => {
  const html = `<table class="hakemisto">
    <tr valign="top"><td class="otsikko">Kuva</td><td class="otsikko">Sivu</td></tr>
    <tr>
     <td class="hakemisto1"><a href="?bid=100&amp;pnum=1" target="kuva">1.jpg</a></td>
     <td class="hakemisto1">Kansi</td><td class="hakemisto3"></td>
    </tr>
    <tr><td class="freetext" style="display: none;">&nbsp;</td></tr>
    <tr>
     <td class="hakemisto2"><a href="?bid=100&pnum=2" target="kuva">2.jpg</a></td>
     <td class="hakemisto2">2, 3</td><td class="hakemisto4">Kylä N:o 1</td>
    </tr>
  </table>`;
  expect(indexOf(html)).toEqual([
    { image: 1, pages: [] },
    { image: 2, pages: [2, 3] }
  ]);
});

test('finds the JPEG on the page of an Image', () => {
  const page =
    '<img src="../kuvat/logo.gif"><img class="x" src="../../kirjat/a/kuvat/2.jpg" id="bookimage" alt="">';
  expect(imageSrcOf(page)).toBe('../../kirjat/a/kuvat/2.jpg');
  expect(imageSrcOf('<p>Ei kuvaa</p>')).toBeNull();
});
