// The Photos list: its thumbnails, the Origin of its Photos, and its scroll to
// the shown Photo.

import { afterAll, expect, test } from 'bun:test';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { Page } from 'playwright';

import { closeBrowser, shot, withApp } from './app';
import { addPhotos, newTree, openList, PHOTOS, rightClickPhoto } from './steps';

afterAll(closeBrowser);

// The corner panel stops the bubble of a right-click. The app must still keep
// the WebKit menu away from a thumbnail.
test('a right-click on a thumbnail in the Photos list shows no WebKit menu', async () => {
  await withApp(async ({ page }) => {
    await newTree(page);
    await addPhotos(page, PHOTOS.slice(0, 1));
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

// The Origin of a Photo: from the add, from the Photo viewer, and for the
// chosen Photos of the list. The list filters by it (ADR-0044).
test('Photos get an Origin, and the list shows the Photos of one Origin', async () => {
  await withApp(async ({ page }) => {
    await newTree(page);
    await addPhotos(page, PHOTOS.slice(0, 1), 'Sedän kuvat');
    const viewer = page.getByRole('region', { name: 'Photo viewer' });
    await viewer.getByRole('button', { name: 'Sedän kuvat' }).waitFor();
    await page.getByRole('button', { name: /^Volumes, Photos/ }).click();
    await shot(page, 'origin-in-viewer');

    // The viewer changes it in the details of the Photo.
    await rightClickPhoto(page, 0.5, 0.5);
    await page.getByRole('menuitem', { name: 'Details…' }).click();
    const form = page.getByRole('dialog', { name: 'Details of the photo' });
    const field = form.getByRole('combobox', { name: 'Origin' });
    await field.fill('kuv');
    await shot(page, 'origin-form');
    await field.fill('Äidin albumi');
    await form.getByRole('button', { name: 'Save' }).click();
    await viewer.getByRole('button', { name: 'Äidin albumi' }).waitFor();
    await page.keyboard.press('Escape');
    await viewer.waitFor({ state: 'detached' });

    // Its row in Changes opens the Photo again.
    await openList(page, 'Changes');
    const row = page.getByRole('button', { name: /Set the origin/ }).first();
    await row.waitFor();
    await shot(page, 'origin-changes');
    await row.click();
    await viewer.getByRole('button', { name: 'Äidin albumi' }).waitFor();
    await page.keyboard.press('Escape');

    // The other Photo has no Origin, until the Choose mode gives it one.
    await addPhotos(page, PHOTOS.slice(1));
    await page.keyboard.press('Escape');
    await openList(page, 'Photos');
    const list = page.locator('sl-photos');
    await list.getByText('2 photos · 2 with no one').waitFor();
    await shot(page, 'origin-list');
    await list.getByRole('button', { name: 'Choose' }).click();
    const thumbs = list.getByRole('button', { name: /^Photo, / });
    await thumbs.nth(1).click();
    await list.getByText('1 photo chosen').waitFor();
    await thumbs.nth(1).click();
    await list.getByText('Choose photos').waitFor();

    // A drag over the list chooses both Photos.
    const first = (await thumbs.nth(0).boundingBox())!;
    const second = (await thumbs.nth(1).boundingBox())!;
    await page.mouse.move(first.x + 5, first.y + 5);
    await page.mouse.down();
    await page.mouse.move(second.x + 20, second.y + 20, { steps: 5 });
    await shot(page, 'origin-dragging');
    await page.mouse.up();
    await list.getByText('2 photos chosen').waitFor();

    // A click on no Photo takes them back, and Esc ends the mode.
    await page.mouse.click(second.x + second.width + 40, second.y + 200);
    await list.getByText('Choose photos').waitFor();
    await thumbs.nth(0).click();
    await page.keyboard.press('Escape');
    await list.getByRole('button', { name: 'Choose' }).click();
    await list.getByText('Choose photos').waitFor();
    await page.mouse.move(first.x + 5, first.y + 5);
    await page.mouse.down();
    await page.mouse.move(second.x + 20, second.y + 20, { steps: 5 });
    await page.mouse.up();
    await list.getByText('2 photos chosen').waitFor();

    // A right-click on a Photo that is not chosen is for that Photo only.
    await thumbs.nth(1).click();
    await list.getByText('1 photo chosen').waitFor();
    await thumbs.nth(0).click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Details…' }).waitFor();
    await page.keyboard.press('Escape');
    await thumbs.nth(1).click();
    await thumbs.nth(1).click({ button: 'right' });
    await shot(page, 'origin-choosing');
    await page.getByRole('menuitem', { name: 'Origin…' }).click();
    const many = page.getByRole('dialog', { name: 'Origin of 2 photos' });
    await many.getByRole('combobox', { name: 'Origin' }).fill('Sedän kuvat');
    await many.getByRole('button', { name: 'Save' }).click();
    await list.getByRole('button', { name: 'Choose' }).waitFor();

    // The other Photo goes back to Äidin albumi from its menu.
    await thumbs.nth(0).click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Details…' }).click();
    const one = page.getByRole('dialog', { name: 'Details of the photo' });
    await one.getByRole('combobox', { name: 'Origin' }).fill('Äidin albumi');
    await one.getByRole('button', { name: 'Save' }).click();
    await one.waitFor({ state: 'detached' });

    const shown = list.getByRole('group', { name: 'Photos shown' });
    await shown.getByRole('button', { name: 'Origin ▾' }).click();
    const menu = page.getByRole('menuitem');
    await menu.first().waitFor();
    await shot(page, 'origin-menu');
    expect(await menu.allInnerTexts()).toEqual(['Sedän kuvat', 'Äidin albumi']);
    // A press in the list closes the menu. The panel stops that press.
    await list.getByText('2 photos · 2 with no one').click();
    await menu.first().waitFor({ state: 'detached' });
    // A second click on the button closes the menu.
    await shown.getByRole('button', { name: 'Origin ▾' }).click();
    await menu.first().waitFor();
    await shown.getByRole('button', { name: 'Origin ▾' }).click();
    await menu.first().waitFor({ state: 'detached' });
    await shown.getByRole('button', { name: 'Origin ▾' }).click();
    await menu.filter({ hasText: 'Äidin albumi' }).click();
    await list.getByText('1 photo · 1 with no one').waitFor();
    await shown.getByRole('button', { name: 'Äidin albumi ▾' }).waitFor();
    await shot(page, 'origin-filtered');
    await shown.getByRole('button', { name: 'No origin' }).click();
    await list.getByText('Every photo has an origin.').waitFor();
  });
});

// Waits until the thumbnail of the shown Photo and its ring are in the grid of
// the list. A scroll after a step is smooth, so it takes some time.
async function waitShownInView(page: Page) {
  const thumb = await page
    .locator('button.photo[aria-current="true"]')
    .elementHandle();
  await page.waitForFunction(
    (el) => {
      const grid = el.closest('.grid');
      if (grid === null) return false;
      const at = el.getBoundingClientRect();
      const box = grid.getBoundingClientRect();
      // The ring of the shown Photo is 3 pixels out from the thumbnail.
      return at.top >= box.top + 3 && at.bottom <= box.bottom - 3;
    },
    thumb,
    { timeout: 2000 }
  );
}

test('the list scrolls the shown photo into view', async () => {
  await withApp(async ({ page }) => {
    await newTree(page);
    // Many copies of one picture make the grid longer than the list. The app
    // keeps one Photo for the same bytes. So a different byte at the end of
    // each copy makes each copy a new Photo.
    const dir = await mkdtemp(join(tmpdir(), 'sl-photos-'));
    const picture = await readFile(PHOTOS[1]!);
    const files = await Promise.all(
      Array.from({ length: 40 }, async (_, i) => {
        const file = join(dir, `photo-${i}.png`);
        await writeFile(file, Buffer.concat([picture, Buffer.from([i])]));
        return file;
      })
    );
    await addPhotos(page, files);
    // The add of all the Photos takes some seconds.
    await page.getByText('Photo 1 of 40').waitFor({ timeout: 20_000 });

    // A step to the last Photo scrolls the list down to it.
    await page.keyboard.press('End');
    await page.getByText('Photo 40 of 40').waitFor();
    await waitShownInView(page);
    await shot(page, 'photos-scrolled');

    // The list scrolls to the shown Photo at the open of the tab, too.
    await page.getByRole('button', { name: /^Volumes, Photos/ }).click();
    await openList(page, 'Photos');
    await waitShownInView(page);

    // A step back to the first Photo scrolls the list up to it.
    await page.keyboard.press('Home');
    await page.getByText('Photo 1 of 40').waitFor();
    await waitShownInView(page);

    // ↓ moves one row of the grid, with four columns at this width.
    await page.keyboard.press('ArrowDown');
    await page.getByText('Photo 5 of 40').waitFor();
    await page.keyboard.press('ArrowUp');
    await page.getByText('Photo 1 of 40').waitFor();
  });
});
