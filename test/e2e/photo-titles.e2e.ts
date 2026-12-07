// The title and the description of a Photo (ADR-0045). The Photo viewer and
// the Photos list both change them. The viewer, the list and Changes show them.

import { afterAll, expect, test } from 'bun:test';
import { resolve } from 'node:path';

import type { Locator, Page } from 'playwright';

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

// Whether the field has the focus.
async function focused(field: Locator) {
  return await field.evaluate((el) => el.matches(':focus'));
}

// A press in the title form or the Origin form stays in the form. The Photo under it does not pan or
// zoom, and the fields get the focus and the caret as usual.
test('a press in a form over the Photo stays in the form', async () => {
  await withApp(async ({ page }) => {
    await newTree(page);
    await addPhotos(page, PHOTOS.slice(0, 1), 'Sedän kuvat');
    const viewer = page.getByRole('region', { name: 'Photo viewer' });
    const photo = viewer.locator('img[alt="Photo"]:not(.hidden)');
    await rightClickPhoto(page);
    await page.getByRole('menuitem', { name: 'Title…' }).click();
    const form = page.getByRole('dialog', { name: 'Title of the photo' });
    const title = form.getByRole('textbox', { name: 'Title' });
    const text = form.getByRole('textbox', { name: 'Description' });
    await title.fill('Kirkonkirjan sivu');

    // A click puts the focus in the other field.
    await text.click();
    expect(await focused(text)).toBe(true);

    // A click near the start of the title puts the caret there.
    const at = await title.boundingBox();
    if (at === null) throw new Error("the title isn't shown");
    await page.mouse.click(at.x + 6, at.y + at.height / 2);
    expect(await focused(title)).toBe(true);
    await page.keyboard.type('X');
    expect(await title.inputValue()).toBe('XKirkonkirjan sivu');

    // A double-click on the card does not zoom the Photo.
    const zoom = await photo.getAttribute('style');
    const heading = form.getByRole('heading', { name: 'Title of the photo' });
    await heading.dblclick();
    expect(await photo.getAttribute('style')).toBe(zoom);

    // A click on the card takes the focus from the field.
    await heading.click();
    expect(await focused(title)).toBe(false);
    await form.getByRole('button', { name: 'Cancel' }).click();

    // The form of the Origin is in the viewer too, so it gets the same checks.
    await rightClickPhoto(page);
    await page.getByRole('menuitem', { name: 'Origin…' }).click();
    const origin = page.getByRole('dialog', { name: 'Origin of the photo' });
    const field = origin.getByRole('combobox', { name: 'Origin' });
    const named = origin.getByRole('heading', { name: 'Origin of the photo' });
    await named.dblclick();
    expect(await photo.getAttribute('style')).toBe(zoom);
    expect(await focused(field)).toBe(false);
    await field.click();
    expect(await focused(field)).toBe(true);
  });
});
