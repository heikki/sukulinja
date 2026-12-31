import { expect, test } from 'bun:test';

import { fileIdOf, sshyImageOf, viewerUrl } from './image-address';

test('gives the address of an Image in Astia and at SSHY, and reads it back', () => {
  const astia = viewerUrl('12', '34');
  expect(astia).toBe(
    'https://astia.narc.fi/uusiastia/viewer/?fileId=34&aineistoId=12'
  );
  expect(fileIdOf(astia)).toBe('34');
  const sshy = viewerUrl('12', 'sshy-17634-24');
  expect(sshy).toBe(
    'https://www.sukuhistoria.fi/sshy/sivut/jasenille/paikat.php?bid=17634&pnum=24'
  );
  expect(fileIdOf(sshy)).toBe('sshy-17634-24');
  expect(fileIdOf('https://example.com/')).toBeNull();
});

test('knows the file id of an Image at SSHY', () => {
  expect(sshyImageOf('sshy-17634-24')).toEqual({ book: '17634', image: 24 });
  expect(sshyImageOf('sshy-17634-24-thumb')).toBeNull();
  expect(sshyImageOf('12345')).toBeNull();
});
