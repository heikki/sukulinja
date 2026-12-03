// Tests the location where an entry can be cited. Every Citation of an Image
// passes this one check, from the app or from a converted reference.

import { expect, test } from 'bun:test';

import { memoryParishes } from './astia/parishes';
import { JUVA, juvaAstia } from './astia/test-parish';
import { OFF_IMAGE, OFFLOADED, OLD_FILMING, openImages } from './images';

const BOX = { left: 100, top: 400, width: 500, height: 50 };
const AT = { volumeId: 'juva-1', image: 7, box: BOX };

// The Juva Images, 1000 by 800 pixels. This computer keeps all of them except
// Image 9 of juva-1, as for an offloaded Volume with no Citation of it.
function images(astia = juvaAstia()) {
  return openImages({
    astia,
    parishes: memoryParishes(),
    sizeOf: async () => await Promise.resolve({ width: 1000, height: 800 }),
    kept: async ({ volumeId, image }) =>
      await Promise.resolve(!(volumeId === 'juva-1' && image === 9))
  });
}

test('an entry on a kept Image of a Volume in the archives can be cited there', async () => {
  expect(await images().imageToCite(AT, [JUVA])).toEqual({
    volume: 'I Aa:1 Pää- ja rippikirjat (1790-1796)',
    fileId: 'juva-1-f7'
  });
});

type At = Parameters<ReturnType<typeof images>['imageToCite']>[0];

test("each reason an entry can't be cited there", async () => {
  const refusals: Array<[string, At, string[]]> = [
    [
      "That Volume isn't in this tree's church books.",
      { ...AT, volumeId: 'elsewhere-1' },
      [JUVA]
    ],
    ["That Volume isn't in this tree's church books.", AT, []],
    ['The volume has images 1–20.', { ...AT, image: 21 }, [JUVA]],
    ['The volume has images 1–20.', { ...AT, image: 0 }, [JUVA]],
    [
      "That isn't the Image's file in Astia.",
      { ...AT, fileId: 'juva-1-f8' },
      [JUVA]
    ],
    [OFF_IMAGE, { ...AT, box: { ...BOX, left: 800 } }, [JUVA]],
    [OFF_IMAGE, { ...AT, box: { ...BOX, left: 100.5 } }, [JUVA]],
    [OFFLOADED, { ...AT, image: 9 }, [JUVA]]
  ];
  for (const [rejected, at, archives] of refusals) {
    // eslint-disable-next-line no-await-in-loop -- one case at a time
    expect(await images().imageToCite(at, archives)).toEqual({ rejected });
  }
});

test('a Volume Astia has re-scanned is refused until switched', async () => {
  const astia = juvaAstia();
  astia.rescan('juva-1', 20);
  await astia.peekImages('juva-1');
  expect(await images(astia).imageToCite(AT, [JUVA])).toEqual({
    rejected: OLD_FILMING
  });
  await astia.refreshImages('juva-1');
  expect(await images(astia).imageToCite(AT, [JUVA])).toMatchObject({
    volume: 'I Aa:1 Pää- ja rippikirjat (1790-1796)'
  });
});
