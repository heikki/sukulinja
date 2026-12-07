// The Timeline of the Photos (ADR-0047). A date puts a Photo at its place on
// the Timeline. A drag moves a Photo with no date, but a dated Photo keeps to
// the order of the dates.

import { afterAll, expect, test } from 'bun:test';
import { resolve } from 'node:path';

import type { Locator, Page } from 'playwright';

import { closeBrowser, shot, withApp } from './app';
import { addPhotos, newTree, openList } from './steps';

afterAll(closeBrowser);

const ICONS = resolve(import.meta.dir, '../../resources/icon.iconset');
const PHOTOS = [
  resolve(import.meta.dir, 'fixtures/church-book-page.jpg'),
  resolve(ICONS, 'icon_256x256.png'),
  resolve(ICONS, 'icon_128x128.png')
];

// The titles of the Photos of the list, in the order of the list.
async function titles(list: Locator) {
  const labels = await list
    .getByRole('button', { name: /, no one$/ })
    .evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')));
  return labels.map((l) => l?.replace(/, no one$/, ''));
}

// Waits until the list shows the titles in this order, for 5 seconds at most.
async function inOrder(
  list: Locator,
  want: string[],
  until = Date.now() + 5000
) {
  const now = await titles(list);
  if (Bun.deepEquals(now, want) || Date.now() > until) {
    expect(now).toEqual(want);
    return;
  }
  await Bun.sleep(50);
  await inOrder(list, want, until);
}

// Gives the Photo its title and date from the menu of the list.
async function describe(page: Page, thumb: Locator, title: string, date = '') {
  await thumb.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Details…' }).click();
  const form = page.getByRole('dialog', { name: 'Details of the photo' });
  await form.getByRole('textbox', { name: 'Title' }).fill(title);
  await form.getByRole('textbox', { name: 'Date' }).fill(date);
  await form.getByRole('button', { name: 'Save' }).click();
  await form.waitFor({ state: 'detached' });
}

// Drags one thumbnail to the left half of the other, and shows the place of
// the drop in a shot before the drop.
async function dragBefore(
  page: Page,
  from: Locator,
  to: Locator,
  name: string
) {
  const a = (await from.boundingBox())!;
  const b = (await to.boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + 10, b.y + b.height / 2, { steps: 5 });
  await page.mouse.move(b.x + 8, b.y + b.height / 2);
  await shot(page, name);
  await page.mouse.up();
}

test('a date and a drag put the Photos in time order', async () => {
  await withApp(async ({ page }) => {
    await newTree(page);
    await addPhotos(page, PHOTOS);
    await page.keyboard.press('Escape');
    await openList(page, 'Photos');
    const list = page.locator('sl-photos');
    const thumbs = list.getByRole('button', { name: /, no one$/ });
    await list.getByText('3 photos · 3 with no one').waitFor();

    await describe(page, thumbs.nth(0), 'Rippikirja', '1930');
    await describe(page, thumbs.nth(1), 'Kuvake');
    await describe(page, thumbs.nth(2), 'Pieni kuvake', '1950');
    expect(await titles(list)).toEqual([
      'Rippikirja',
      'Kuvake',
      'Pieni kuvake'
    ]);

    // A dated Photo goes past a Photo with no date.
    await dragBefore(page, thumbs.nth(0), thumbs.nth(2), 'timeline-drag');
    await inOrder(list, ['Kuvake', 'Rippikirja', 'Pieni kuvake']);

    // A Photo from 1950 does not go before a Photo from 1930.
    await dragBefore(page, thumbs.nth(2), thumbs.nth(1), 'timeline-refused');
    expect(await titles(list)).toEqual([
      'Kuvake',
      'Rippikirja',
      'Pieni kuvake'
    ]);

    // A new date moves the Photo to the nearest place that the date allows.
    await describe(page, thumbs.nth(2), 'Pieni kuvake', '1920');
    await inOrder(list, ['Kuvake', 'Pieni kuvake', 'Rippikirja']);
  });
});
