// A new version of a Photo (ADR-0048). A new scan with another crop and a
// higher resolution replaces the Photo at once, and its Tag moves with the
// picture. Another picture waits for the person, who can cancel.

import { afterAll, expect, test } from 'bun:test';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import type { Page } from 'playwright';

import { readPng, writePng } from '@/server/common/png';

import { closeBrowser, shot, withApp } from './app';
import { addPhotos, newTree } from './steps';

afterAll(closeBrowser);

const PAGE = resolve(import.meta.dir, 'fixtures/church-book-page.jpg');
const OTHER = resolve(
  import.meta.dir,
  '../../resources/icon.iconset/icon_256x256.png'
);

// A new scan of the page: 100 pixels less at the left, 30 less at the top,
// and 1.6 times the pixels on each side.
async function rescan() {
  const raw = readPng(
    await new Bun.Image(PAGE).png({ compressionLevel: 0 }).bytes()
  );
  const [left, top, width, height] = [100, 30, 850, 600];
  const row = width * raw.channels;
  const pixels = new Uint8Array(row * height);
  for (let y = 0; y < height; y++) {
    const from = ((top + y) * raw.width + left) * raw.channels;
    pixels.set(raw.pixels.subarray(from, from + row), y * row);
  }
  const cut = writePng({ ...raw, width, height, pixels });
  const dir = await mkdtemp(join(tmpdir(), 'photo-version-'));
  const path = join(dir, 'Kastetut 1795 600dpi.jpg');
  await writeFile(
    path,
    await new Bun.Image(cut).resize(1360, 960).jpeg({ quality: 85 }).bytes()
  );
  return path;
}

// A right-click on the shown Photo, at `x` and `y` as fractions of its size.
async function rightClickPhoto(page: Page, x: number, y: number) {
  const viewer = page.getByRole('region', { name: 'Photo viewer' });
  const photo = viewer.locator('img[alt="Photo"]:not(.hidden)');
  await photo.waitFor();
  const at = await photo.boundingBox();
  if (at === null) throw new Error("the Photo isn't shown");
  await page.mouse.click(at.x + at.width * x, at.y + at.height * y, {
    button: 'right'
  });
}

async function replaceWith(page: Page, file: string) {
  await rightClickPhoto(page, 0.5, 0.8);
  const chooser = page.waitForEvent('filechooser');
  await page
    .getByRole('menuitem', { name: 'Replace with new version…' })
    .click();
  await (await chooser).setFiles(file);
}

// The Box of the person on the Photo, as a part of the shown Photo.
async function boxPart(page: Page) {
  const viewer = page.getByRole('region', { name: 'Photo viewer' });
  const photo = await viewer
    .locator('img[alt="Photo"]:not(.hidden)')
    .boundingBox();
  const box = await viewer.locator('[data-key]').first().boundingBox();
  if (photo === null || box === null) throw new Error('nothing shown');
  return {
    x: (box.x - photo.x) / photo.width,
    y: (box.y - photo.y) / photo.height
  };
}

test('a new scan replaces a Photo and moves its Tag, another picture asks', async () => {
  const newScan = await rescan();
  await withApp(async ({ page }) => {
    await newTree(page);
    await addPhotos(page, [PAGE]);
    const viewer = page.getByRole('region', { name: 'Photo viewer' });

    // Matti gets a Tag on his row of the page, at (230, 120).
    await rightClickPhoto(page, 0.23, 0.17);
    await page.getByRole('menuitem', { name: 'Tag someone here…' }).click();
    await page.getByRole('menuitem', { name: 'Matti Esimerkki' }).click();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.getByText(/^Tagging /).waitFor({ state: 'detached' });
    await page.mouse.move(5, 5);
    const before = await boxPart(page);
    await shot(page, 'versions-before');

    // The new scan replaces it with no question. The Tag stays on his row.
    await replaceWith(page, newScan);
    await viewer.locator('img[src$=".jpg"]:not(.hidden)').waitFor();
    await page.getByText(/^Comparing with /).waitFor({ state: 'detached' });
    await page.mouse.move(5, 5);
    const after = await boxPart(page);
    expect(after.x).toBeCloseTo((before.x * 1000 - 100) / 850, 1);
    expect(after.y).toBeCloseTo((before.y * 700 - 30) / 600, 1);
    await shot(page, 'versions-replaced');

    // Its Details show the size of the new picture and of its file.
    await rightClickPhoto(page, 0.5, 0.8);
    await page.getByRole('menuitem', { name: 'Details…' }).click();
    const form = page.getByRole('dialog', { name: 'Details of the photo' });
    await form.getByText(/^1360 × 960 px · \d+ kB$/).waitFor();
    await shot(page, 'versions-size');
    await form.getByRole('button', { name: 'Cancel' }).click();

    // Another picture shows with its Boxes, and waits.
    await replaceWith(page, OTHER);
    await page.getByText(/seems to be another picture/).waitFor();
    await shot(page, 'versions-other');
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await page
      .getByText(/seems to be another picture/)
      .waitFor({ state: 'detached' });
    await viewer.locator('img[src$=".jpg"]:not(.hidden)').waitFor();
  });
});
