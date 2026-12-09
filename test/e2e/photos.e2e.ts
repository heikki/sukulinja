// Photos added to a dataset, with Tags for their people. The first Photo with a
// Tag of a person is their portrait, until a person chooses another. A Tag and
// a Photo can be deleted. A click on a person in People here moves a zoomed
// Photo to their Tag.

import { afterAll, expect, test } from 'bun:test';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import type { Locator, Page } from 'playwright';

import { closeBrowser, shot, withApp } from './app';
import {
  addPhotos,
  addRelative,
  boxOf,
  newTree,
  openList,
  openSection
} from './steps';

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
    await addPhotos(page, PHOTOS);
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
    await addPhotos(page, PHOTOS.slice(0, 1));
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
    await addPhotos(page, PHOTOS.slice(0, 1));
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

// The Tag of the Selected person shows while the pointer is off the Photo. On
// the Photo, it shows only during a hover of its Box.
test('the Tag of the Selected person hides under the pointer', async () => {
  await withApp(async ({ page }) => {
    await newTree(page);
    await addPhotos(page, PHOTOS.slice(0, 1));
    await tag(page, 0.3, 0.3, 'Matti Esimerkki');
    const viewer = page.getByRole('region', { name: 'Photo viewer' });
    await viewer.getByRole('button', { name: /Matti Esimerkki/ }).waitFor();
    await page.keyboard.press('Escape');
    await viewer.waitFor({ state: 'detached' });

    await boxOf(page, 'Matti').click();
    await openSection(page, 'Photos');
    await page.locator('sl-person-panel button.photo').click();
    await viewer.locator('img[alt="Photo"]:not(.hidden)').waitFor();
    const hovered = viewer.locator('.box.hovered');
    await hovered.waitFor();
    await shot(page, 'photo-tag-off-photo');

    const photo = viewer.locator('img[alt="Photo"]:not(.hidden)');
    const at = await photo.boundingBox();
    if (at === null) throw new Error("the Photo isn't shown");
    await page.mouse.move(at.x + at.width * 0.8, at.y + at.height * 0.8);
    await hovered.waitFor({ state: 'detached' });
    await shot(page, 'photo-tag-on-photo');

    await page.mouse.move(at.x + at.width * 0.3, at.y + at.height * 0.3);
    await hovered.waitFor();
  });
});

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
