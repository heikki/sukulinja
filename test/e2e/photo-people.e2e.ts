// People here in the Photo viewer: a click on a person moves a zoomed Photo to
// their Tag, and the rows read like a caption. The search for a new Tag stays
// inside the viewer.

import { afterAll, expect, test } from 'bun:test';

import type { Locator, Page } from 'playwright';

import { closeBrowser, shot, withApp } from './app';
import {
  addPhotos,
  addRelative,
  boxOf,
  newTree,
  PHOTOS,
  rightClickPhoto,
  tag
} from './steps';

afterAll(closeBrowser);

// True when the whole element is on the stage of the Photo viewer.
async function onStage(page: Page, element: Locator) {
  const stage = await page
    .getByRole('region', { name: 'Photo viewer' })
    .locator('.stage')
    .boundingBox();
  const at = await element.boundingBox();
  if (stage === null || at === null) return false;
  return (
    at.x >= stage.x &&
    at.y >= stage.y &&
    at.x + at.width <= stage.x + stage.width &&
    at.y + at.height <= stage.y + stage.height
  );
}

// Waits until `onStage` gives `shown`. The wait stops after about 5 s.
async function waitOnStage(
  page: Page,
  element: Locator,
  shown: boolean,
  tries = 50
): Promise<void> {
  if ((await onStage(page, element)) === shown) return;
  if (tries === 0) {
    throw new Error(`the Tag is not ${shown ? 'on' : 'off'} the stage`);
  }
  await page.waitForTimeout(100);
  await waitOnStage(page, element, shown, tries - 1);
}

test('a click in People here moves a zoomed Photo to the Tag', async () => {
  await withApp(async ({ page }) => {
    await newTree(page);
    await addPhotos(page, PHOTOS.slice(0, 1));
    await tag(page, 0.85, 0.85, 'Matti Esimerkki');
    const viewer = page.getByRole('region', { name: 'Photo viewer' });
    const box = viewer.locator('[data-key]');
    await box.waitFor();

    // A zoom in at the top left corner of the Photo.
    const photo = viewer.locator('img[alt="Photo"]:not(.hidden)');
    const at = await photo.boundingBox();
    if (at === null) throw new Error("the Photo isn't shown");
    await page.mouse.move(at.x + 5, at.y + 5);
    await page.mouse.wheel(0, -1600);
    await waitOnStage(page, box, false);
    await shot(page, 'photo-people-zoomed');

    await viewer.getByRole('button', { name: /Matti Esimerkki/ }).click();
    await waitOnStage(page, box, true);
    await shot(page, 'photo-people-revealed');
  });
});

test('People here lists the Tags like a caption reads them', async () => {
  await withApp(async ({ page }) => {
    await newTree(page);
    await addRelative(page, 'Matti', 'Add father…', ['Juho', 'Esimerkki']);
    await addRelative(page, 'Matti', 'Add mother…', ['Maria', 'Malli']);
    await boxOf(page, 'Matti').click();
    await addPhotos(page, PHOTOS.slice(0, 1));

    // The order of the Tags is not the order of the rows.
    await tag(page, 0.5, 0.75, 'Matti Esimerkki');
    await tag(page, 0.7, 0.3, 'Juho Esimerkki');
    await tag(page, 0.3, 0.35, 'Maria Malli');
    const viewer = page.getByRole('region', { name: 'Photo viewer' });
    const names = viewer.locator('.row .name');
    await names.nth(2).waitFor();
    expect(await names.allInnerTexts()).toEqual([
      'Maria Malli',
      'Juho Esimerkki',
      'Matti Esimerkki'
    ]);
    // A hover on a row shows the Tag of the row in the shot.
    await names.first().hover();
    await shot(page, 'photo-people-caption-order');
  });
});

test('the search of a Tag near the right edge stays inside the viewer', async () => {
  await withApp(async ({ page }) => {
    await newTree(page);
    await addPhotos(page, PHOTOS.slice(0, 1));

    await rightClickPhoto(page, 0.98, 0.98);
    await page.getByRole('menuitem', { name: 'Tag someone here…' }).click();
    await page.getByRole('menuitem', { name: 'Someone else…' }).click();
    await page.getByRole('combobox').fill('Matti');
    const results = page.getByRole('listbox');
    await results.waitFor();
    await shot(page, 'photos-search-edge');

    // People here is to the right of the stage.
    const viewer = page.getByRole('region', { name: 'Photo viewer' });
    const side = await viewer
      .getByRole('heading', { name: 'People here' })
      .boundingBox();
    const frame = await viewer.boundingBox();
    const list = await results.boundingBox();
    if (side === null || frame === null || list === null) {
      throw new Error('nothing is shown');
    }
    expect(list.x + list.width).toBeLessThanOrEqual(side.x);
    expect(list.y + list.height).toBeLessThanOrEqual(frame.y + frame.height);
  });
});
