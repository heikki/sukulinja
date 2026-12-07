// A Reminder on a Photo. The menu of the Photo viewer starts it. The line of
// the Reminder gives the title of the Photo, and it opens the Photo again. The
// delete of the Photo deletes its Reminders.

import { afterAll, test } from 'bun:test';
import { resolve } from 'node:path';

import type { Page } from 'playwright';

import { closeBrowser, shot, withApp } from './app';
import { addPhotos, newTree, openList } from './steps';

afterAll(closeBrowser);

const PHOTO = resolve(import.meta.dir, 'fixtures/church-book-page.jpg');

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

test('a Reminder on a Photo opens the Photo, and goes with it', async () => {
  await withApp(async ({ page }) => {
    await newTree(page);
    await addPhotos(page, [PHOTO], 'Sedän kuvat');
    const viewer = page.getByRole('region', { name: 'Photo viewer' });
    await viewer.waitFor();

    await rightClickPhoto(page);
    const item = page.getByRole('menuitem', { name: 'Add reminder…' });
    await item.waitFor();
    await shot(page, 'photo-reminder-menu');
    await item.click();
    const modal = page.getByRole('dialog', { name: 'Add a reminder' });
    await modal.getByText('Photo', { exact: true }).waitFor();
    await modal.getByLabel('Reminder text').fill('Who is on the left?');
    await shot(page, 'photo-reminder-form');
    await modal.getByLabel('Reminder text').press('Meta+Enter');
    await modal.waitFor({ state: 'detached' });
    const list = page.locator('sl-reminders');
    await list.getByText('Who is on the left?').waitFor();
    const line = list.getByRole('button', { name: 'Photo', exact: true });
    await line.waitFor();
    await shot(page, 'photo-reminder-written');

    // A title of the Photo shows on the line. The first Esc closes the list.
    await page.keyboard.press('Escape');
    await list.waitFor({ state: 'detached' });
    await rightClickPhoto(page);
    await page.getByRole('menuitem', { name: 'Details…' }).click();
    const title = page
      .getByRole('dialog', { name: 'Details of the photo' })
      .getByRole('textbox', { name: 'Title' });
    await title.fill('Kirkonkirjan sivu');
    await title.press('Enter');
    await title.waitFor({ state: 'detached' });

    // The line opens the Photo in the viewer.
    await page.keyboard.press('Escape');
    await viewer.waitFor({ state: 'detached' });
    await openList(page, 'Reminders');
    const titled = list.getByRole('button', {
      name: 'Photo · Kirkonkirjan sivu'
    });
    await titled.waitFor();
    await shot(page, 'photo-reminder-titled');
    await titled.click();
    await viewer.waitFor();
    await shot(page, 'photo-reminder-opened');

    // The delete of the Photo deletes its Reminder.
    await rightClickPhoto(page);
    await page.getByRole('menuitem', { name: 'Delete photo' }).click();
    await page
      .getByRole('alertdialog', { name: 'Delete photo?' })
      .getByRole('button', { name: 'Delete', exact: true })
      .click();
    await viewer.waitFor({ state: 'detached' });
    await openList(page, 'Reminders');
    await list.getByText('No open Reminders.').waitFor();
  });
});
