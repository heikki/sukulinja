// The title and the description of a Photo (ADR-0045). The Photo viewer and
// the Photos list both change them. The viewer, the list and Changes show them.

import { afterAll, test } from 'bun:test';
import { resolve } from 'node:path';

import type { Page } from 'playwright';

import { closeBrowser, shot, withApp } from './app';
import { addPhotos, newTree, openList } from './steps';

afterAll(closeBrowser);

const PHOTOS = [
  resolve(import.meta.dir, 'fixtures/church-book-page.jpg'),
  resolve(import.meta.dir, '../../resources/icon.iconset/icon_256x256.png')
];

// A right-click on the middle of the shown Photo, after its draw.
async function rightClickPhoto(page: Page) {
  const viewer = page.getByRole('region', { name: 'Photo viewer' });
  const photo = viewer.locator('img[alt="Photo"]:not(.hidden)');
  await photo.waitFor();
  const at = await photo.boundingBox();
  if (at === null) throw new Error("the Photo isn't shown");
  await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2, {
    button: 'right'
  });
}

test('a Photo gets a title and a description', async () => {
  await withApp(async ({ page }) => {
    await newTree(page);
    await addPhotos(page, PHOTOS, 'Sedän kuvat');
    const viewer = page.getByRole('region', { name: 'Photo viewer' });
    await page.getByText('Photo 1 of 2').waitFor();

    // The viewer gives the first Photo its texts from its menu.
    await rightClickPhoto(page);
    const item = page.getByRole('menuitem', { name: 'Title…' });
    await item.waitFor();
    await shot(page, 'title-menu');
    await item.click();
    const form = page.getByRole('dialog', { name: 'Title of the photo' });
    await form
      .getByRole('textbox', { name: 'Title' })
      .fill('Kirkonkirjan sivu');
    const text = form.getByRole('textbox', { name: 'Description' });
    await text.fill('Juvan rippikirja, 1820-luku.');
    await text.press('Enter');
    await text.pressSequentially('Sedän laatikosta.');
    await shot(page, 'title-form');
    await text.press('Meta+Enter');
    await form.waitFor({ state: 'detached' });
    await viewer.getByRole('button', { name: /Kirkonkirjan sivu/ }).waitFor();
    await shot(page, 'title-in-viewer');

    // The list shows the title under the thumbnail, and its menu changes it.
    await page.keyboard.press('Escape');
    await viewer.waitFor({ state: 'detached' });
    await openList(page, 'Photos');
    const list = page.locator('sl-photos');
    const thumb = list.getByRole('button', { name: /^Kirkonkirjan sivu, / });
    await thumb.waitFor();
    await list.getByRole('button', { name: /^Photo, / }).click({
      button: 'right'
    });
    await page.getByRole('menuitem', { name: 'Title…' }).click();
    const other = page.getByRole('dialog', { name: 'Title of the photo' });
    await other
      .getByRole('textbox', { name: 'Title' })
      .fill('Sukulinjan kuvake');
    await other.getByRole('textbox', { name: 'Title' }).press('Enter');
    await list.getByRole('button', { name: /^Sukulinjan kuvake, / }).waitFor();
    await shot(page, 'title-list');

    await openList(page, 'Changes');
    await page
      .getByRole('button', { name: /Set the description of a photo/ })
      .waitFor();
    await shot(page, 'title-changes');
  });
});
