// A dataset exported as its GEDZIP (ADR-0013) comes back complete after an
// import of the file. The GEDZIP is the one copy of the tree outside the app.

import { afterAll, expect, test } from 'bun:test';
import { join, resolve } from 'node:path';

import type { Page } from 'playwright';

import { closeBrowser, shot, withApp } from './app';
import { importTree, openList } from './steps';

afterAll(closeBrowser);

// The number of photos in the Photos list of the dataset.
async function photosOf(page: Page, slug: string) {
  await page.goto(new URL(`/d/${slug}/`, page.url()).toString());
  await openList(page, 'Photos');
  const photos = page.getByRole('button', { name: /^Photo, / });
  await photos.first().waitFor();
  return await photos.count();
}

// The demo of the app, with its photos.
const DEMO = resolve(import.meta.dir, '../../resources/demo/bourbon.gdz');

test('an exported GEDZIP imports back as the same tree', async () => {
  await withApp(async ({ page, exportDir }) => {
    await importTree(page, DEMO, 'Bourbon');
    await page.goto(new URL('/', page.url()).toString());

    await page.getByRole('button', { name: 'More for Bourbon' }).click();
    await page.getByRole('menuitem', { name: /^Export GEDZIP/ }).click();
    const saved = join(exportDir, 'bourbon.gdz');
    await page.getByText(`Exported Bourbon as GEDZIP to ${saved}.`).waitFor();

    await importTree(page, saved, 'Takaisin');
    await page.goto(new URL('/', page.url()).toString());
    const sizes = page.getByText(/\d+ people · \d+ families/);
    await sizes.nth(1).waitFor();
    const [before, after] = await sizes.allInnerTexts();
    expect(after).toBe(before);
    await shot(page, 'gedzip-round-trip');
    expect(await photosOf(page, 'takaisin')).toBe(
      await photosOf(page, 'bourbon')
    );
  });
});
