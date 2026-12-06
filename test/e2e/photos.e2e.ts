// Photos added to a dataset, with Tags for their people. The first Photo with a
// Tag of a person is their portrait, until a person chooses another. A Tag and
// a Photo can be deleted.

import { afterAll, expect, test } from 'bun:test';
import { resolve } from 'node:path';

import type { Page } from 'playwright';

import { closeBrowser, shot, withApp } from './app';
import { boxOf, newTree, openList, openSection } from './steps';

afterAll(closeBrowser);

const PHOTOS = [
  resolve(import.meta.dir, 'fixtures/church-book-page.jpg'),
  resolve(import.meta.dir, '../../resources/icon.iconset/icon_256x256.png')
];

// The Photo that the Photos list names by its people, after the viewer shows
// it: the `people`, or nobody.
async function openPhoto(page: Page, label: string, people: string[]) {
  await openList(page, 'Photos');
  await page.getByRole('button', { name: label }).click();
  const viewer = page.getByRole('region', { name: 'Photo viewer' });
  if (people.length === 0) {
    await viewer.getByText('No one is linked to or tagged here.').waitFor();
  }
  for (const name of people) {
    // eslint-disable-next-line no-await-in-loop -- each in turn
    await viewer.getByRole('button', { name }).waitFor();
  }
}

// A right-click on the shown Photo after its draw, at `x` and `y` as fractions
// of its size.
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

// A Tag on the shown Photo for a person from the menu.
async function tag(page: Page, x: number, y: number, who: string) {
  await rightClickPhoto(page, x, y);
  await page.getByRole('menuitem', { name: 'Tag someone here…' }).click();
  await page.getByRole('menuitem', { name: who }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByText(/^Tagging /).waitFor({ state: 'detached' });
}

// The portrait in the box of the person, after its draw.
async function portraitOf(page: Page, name: string) {
  const portrait = boxOf(page, name).locator('image.avatar-img');
  await portrait.waitFor();
  return await portrait.getAttribute('href');
}

test('people are tagged in photos, one their portrait', async () => {
  await withApp(async ({ page }) => {
    await newTree(page);
    expect(await boxOf(page, 'Matti').locator('image').count()).toBe(0);

    // The test adds both at once. The first opens.
    await openList(page, 'Photos');
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Add photos…' }).click();
    await (await chooser).setFiles(PHOTOS);
    await page.getByText('Photo 1 of 2').waitFor();

    // With his Tag in the first Photo, it is his portrait.
    await tag(page, 0.3, 0.3, 'Matti Esimerkki');
    const people = page.getByRole('region', { name: 'Photo viewer' });
    await people.getByRole('button', { name: /Matti Esimerkki/ }).waitFor();
    await shot(page, 'photos-tagged');

    // His father gets a Tag during his add, from the same menu.
    await rightClickPhoto(page, 0.7, 0.3);
    await page.getByRole('menuitem', { name: 'Tag someone here…' }).click();
    await page.getByRole('menuitem', { name: 'New father…' }).click();
    await page.getByLabel('Given names').fill('Juho');
    await page.getByLabel('Surname').fill('Esimerkki');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await people.getByRole('button', { name: /Juho Esimerkki/ }).waitFor();

    await page.keyboard.press('Escape');
    const first = await portraitOf(page, 'Matti');
    expect(first).not.toBeNull();
    await boxOf(page, 'Juho').locator('image.avatar-img').waitFor();

    // The other Photo is not his portrait until a person chooses it.
    await openPhoto(page, 'Photo, no one', []);
    await tag(page, 0.5, 0.5, 'Matti Esimerkki');
    await page.locator('[data-key]').click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Use as portrait' }).click();
    await page.keyboard.press('Escape');
    await boxOf(page, 'Matti')
      .locator(`image.avatar-img:not([href="${first}"])`)
      .waitFor();
    await openPhoto(page, 'Photo, 1 person', ['Matti Esimerkki']);
    await page.locator('[data-key]').click({ button: 'right' });
    expect(await page.getByRole('menuitem').allInnerTexts()).toEqual([
      'Edit',
      'Delete'
    ]);

    // The test removes his Tag from it, then deletes the other Photo.
    await page.getByRole('menuitem', { name: 'Delete' }).click();
    const untag = page.getByRole('alertdialog', { name: 'Delete tag?' });
    await untag.waitFor();
    await shot(page, 'photos-untag-asked');
    await untag.getByRole('button', { name: 'Delete', exact: true }).click();
    await page.getByText('No one is linked to or tagged here.').waitFor();

    await page.keyboard.press('Escape');
    await openPhoto(page, 'Photo, 2 people', [
      'Matti Esimerkki',
      'Juho Esimerkki'
    ]);
    await rightClickPhoto(page, 0.5, 0.9);
    await page.getByRole('menuitem', { name: 'Delete photo' }).click();
    const remove = page.getByRole('alertdialog', { name: 'Delete photo?' });
    await remove.waitFor();
    await shot(page, 'photos-delete-asked');
    await remove.getByRole('button', { name: 'Delete', exact: true }).click();
    await page.keyboard.press('Escape');
    await openList(page, 'Photos');
    await page
      .getByRole('button', { name: /^Photo, / })
      .first()
      .waitFor();
    expect(await page.getByRole('button', { name: /^Photo, / }).count()).toBe(
      1
    );
  });
});

test("the person panel's Photos show the person's face", async () => {
  await withApp(async ({ page }) => {
    await newTree(page);
    await openList(page, 'Photos');
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Add photos…' }).click();
    await (await chooser).setFiles(PHOTOS.slice(0, 1));
    await tag(page, 0.3, 0.3, 'Matti Esimerkki');
    const viewer = page.getByRole('region', { name: 'Photo viewer' });
    await viewer.getByRole('button', { name: /Matti Esimerkki/ }).waitFor();
    await page.keyboard.press('Escape');
    await viewer.waitFor({ state: 'detached' });

    // The crop is his Tag, as for his portrait.
    await boxOf(page, 'Matti').click();
    await openSection(page, 'Photos');
    const tile = page.locator('sl-person-panel button.photo img');
    await tile.waitFor();
    expect(await tile.getAttribute('src')).toStartWith('blob:');
  });
});

test("a person's Photo clicked again leaves the Photo viewer open, its × closes it", async () => {
  await withApp(async ({ page }) => {
    await newTree(page);
    await openList(page, 'Photos');
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Add photos…' }).click();
    await (await chooser).setFiles(PHOTOS.slice(0, 1));
    await tag(page, 0.3, 0.3, 'Matti Esimerkki');
    const viewer = page.getByRole('region', { name: 'Photo viewer' });
    await viewer.getByRole('button', { name: /Matti Esimerkki/ }).waitFor();
    await page.keyboard.press('Escape');
    await viewer.waitFor({ state: 'detached' });

    await boxOf(page, 'Matti').click();
    await openSection(page, 'Photos');
    const tile = page.locator('sl-person-panel button.photo');
    await tile.click();
    await viewer.waitFor();
    await tile.click();
    await page.waitForTimeout(300);
    expect(await viewer.isVisible()).toBe(true);
    await shot(page, 'photo-viewer-close');

    await viewer.getByRole('button', { name: 'Close the viewer' }).click();
    await viewer.waitFor({ state: 'detached' });
  });
});

// The corner panel stops the bubble of a right-click. The app must still keep
// the WebKit menu away from a thumbnail.
test('a right-click on a thumbnail in the Photos list shows no WebKit menu', async () => {
  await withApp(async ({ page }) => {
    await newTree(page);
    await openList(page, 'Photos');
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Add photos…' }).click();
    await (await chooser).setFiles(PHOTOS.slice(0, 1));
    await page.getByText('Photo', { exact: true }).waitFor();
    await openList(page, 'Photos');
    const thumb = page.locator('sl-photos button.photo img');
    await thumb.waitFor();
    const shown = await thumb.evaluate((img) =>
      img.dispatchEvent(
        new MouseEvent('contextmenu', {
          bubbles: true,
          composed: true,
          cancelable: true
        })
      )
    );
    expect(shown).toBe(false);
  });
});
