// A person can be related to a Photo with no Box, for example when the Photo
// shows their funeral (ADR-0046). People here lists them under their own
// heading. A right-click on their row removes them. A Tag of a related person
// gives them a Box.

import { afterAll, expect, test } from 'bun:test';
import { resolve } from 'node:path';

import type { Page } from 'playwright';

import { closeBrowser, shot, withApp } from './app';
import { addPhotos, addRelative, boxOf, newTree, openList } from './steps';

afterAll(closeBrowser);

const PHOTO = resolve(import.meta.dir, 'fixtures/church-book-page.jpg');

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

test('a related person shows under their own heading, and goes', async () => {
  await withApp(async ({ page }) => {
    await newTree(page);
    await addRelative(page, 'Matti', 'Add father…', ['Juho', 'Esimerkki']);
    await boxOf(page, 'Matti').click();
    await addPhotos(page, [PHOTO]);
    const viewer = page.getByRole('region', { name: 'Photo viewer' });
    const related = viewer.getByRole('list', { name: 'Related people' });

    // Matti has a Tag. His father is related, with no Box.
    await rightClickPhoto(page, 0.3, 0.3);
    await page.getByRole('menuitem', { name: 'Tag someone here…' }).click();
    await page.getByRole('menuitem', { name: 'Matti Esimerkki' }).click();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.getByText(/^Tagging /).waitFor({ state: 'detached' });
    await rightClickPhoto(page, 0.7, 0.6);
    await shot(page, 'related-menu');
    await page.getByRole('menuitem', { name: 'Add related person…' }).click();
    await page.getByText('Who is related?').waitFor();
    await shot(page, 'related-pick');
    await page.getByRole('menuitem', { name: 'Juho Esimerkki' }).click();
    await related.getByRole('button', { name: /Juho Esimerkki/ }).waitFor();
    await shot(page, 'related-shown');

    // He is no longer offered as related, because he is on the Photo.
    await rightClickPhoto(page, 0.7, 0.6);
    await page.getByRole('menuitem', { name: 'Add related person…' }).click();
    await page.getByText('Who is related?').waitFor();
    expect(
      await page.getByRole('menuitem', { name: 'Juho Esimerkki' }).count()
    ).toBe(0);
    await page.keyboard.press('Escape');

    // A right-click on his row removes him.
    await related
      .getByRole('button', { name: /Juho Esimerkki/ })
      .click({ button: 'right' });
    await shot(page, 'related-row-menu');
    await page.getByRole('menuitem', { name: 'Remove from photo' }).click();
    await related.waitFor({ state: 'detached' });

    // A Tag of a related person gives him a Box.
    await rightClickPhoto(page, 0.7, 0.6);
    await page.getByRole('menuitem', { name: 'Add related person…' }).click();
    await page.getByRole('menuitem', { name: 'Juho Esimerkki' }).click();
    await related.getByRole('button', { name: /Juho Esimerkki/ }).waitFor();
    await rightClickPhoto(page, 0.7, 0.3);
    await page.getByRole('menuitem', { name: 'Tag someone here…' }).click();
    await page.getByRole('menuitem', { name: 'Juho Esimerkki' }).click();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await related.waitFor({ state: 'detached' });
    await viewer.getByRole('button', { name: /Juho Esimerkki/ }).waitFor();
    await page.keyboard.press('Escape');

    await openList(page, 'Changes');
    await page.getByText('Added as related to a photo').first().waitFor();
    await page.getByText('Removed as related to a photo').waitFor();
    await shot(page, 'related-changes');
  });
});
