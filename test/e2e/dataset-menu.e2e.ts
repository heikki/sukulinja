// The menu of a dataset on the list: rename, duplicate and delete.

import { afterAll, expect, test } from 'bun:test';

import type { Page } from 'playwright';

import { closeBrowser, shot, withApp } from './app';
import { boxOf, newTree } from './steps';

afterAll(closeBrowser);

async function menuOf(page: Page, name: string) {
  await page.getByRole('button', { name: `More for ${name}` }).click();
  return page.getByRole('menu');
}

async function toList(page: Page) {
  await page.goto(new URL('/', page.url()).toString());
}

test('a dataset is duplicated, renamed and deleted from its menu', async () => {
  await withApp(async ({ page }) => {
    await newTree(page);
    await toList(page);

    await menuOf(page, 'Esimerkin suku');
    await shot(page, 'dataset-menu');
    await page.getByRole('menuitem', { name: 'Duplicate…' }).click();
    const dialog = page.getByRole('dialog');
    const copyName = dialog.getByLabel('Name', { exact: true });
    expect(await copyName.inputValue()).toBe('Esimerkin suku copy');
    await shot(page, 'dataset-duplicate');
    await dialog.getByRole('button', { name: 'Duplicate' }).click();
    await page.getByRole('link', { name: /^Esimerkin suku copy/ }).waitFor();
    await shot(page, 'dataset-duplicated');

    await menuOf(page, 'Esimerkin suku copy');
    await page.getByRole('menuitem', { name: 'Rename…' }).click();
    const name = dialog.getByLabel('Name', { exact: true });
    await name.fill('Esimerkin suku');
    await dialog.getByRole('button', { name: 'Rename' }).click();
    await dialog
      .getByText("There's a dataset named Esimerkin suku already.")
      .waitFor();
    await name.fill('Toinen suku');
    await shot(page, 'dataset-rename');
    await dialog.getByRole('button', { name: 'Rename' }).click();
    await page.getByRole('link', { name: /^Toinen suku/ }).click();
    await page.waitForURL(/\/d\/toinen-suku\//u);
    await boxOf(page, 'Matti').waitFor();

    await toList(page);
    await menuOf(page, 'Toinen suku');
    await page.getByRole('menuitem', { name: 'Delete…' }).click();
    await page.getByRole('button', { name: 'Delete' }).click();
    await page.getByRole('link', { name: /^Toinen suku/ }).waitFor({
      state: 'detached'
    });
    await shot(page, 'dataset-deleted');
  });
});
