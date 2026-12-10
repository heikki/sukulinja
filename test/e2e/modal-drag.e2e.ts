// A drag of the title moves a modal: a form, an ask and the import dialog.
// The modal stays inside the window, and each open starts in the centre. A
// press outside a form does not close it.

import { afterAll, expect, test } from 'bun:test';
import { resolve } from 'node:path';

import type { Locator, Page } from 'playwright';

import { closeBrowser, shot, withApp } from './app';
import { newTree, openDock } from './steps';

afterAll(closeBrowser);

async function boxOf(modal: Locator) {
  const box = await modal.boundingBox();
  if (box === null) throw new Error('The modal is not shown.');
  return box;
}

// Drags the title of `modal` by `by`, and gives the box before the drag.
async function dragTitle(
  page: Page,
  modal: Locator,
  by: { x: number; y: number }
) {
  const before = await boxOf(modal);
  const title = await boxOf(modal.getByRole('heading').first());
  const x = title.x + 20;
  const y = title.y + title.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + by.x / 2, y + by.y / 2);
  await page.mouse.move(x + by.x, y + by.y);
  await page.mouse.up();
  return before;
}

async function expectMovedBy(
  page: Page,
  modal: Locator,
  by: { x: number; y: number }
) {
  const before = await dragTitle(page, modal, by);
  const after = await boxOf(modal);
  expect(Math.round(after.x - before.x)).toBe(by.x);
  expect(Math.round(after.y - before.y)).toBe(by.y);
}

test('modals move with a drag of the title', async () => {
  await withApp(async ({ page }) => {
    // The import dialog.
    await page
      .locator('#file-input')
      .setInputFiles(resolve(import.meta.dir, 'fixtures', 'notes.ged'));
    const modal = page.getByRole('dialog');
    await expectMovedBy(page, modal, { x: 150, y: -80 });
    await shot(page, 'import-moved');
    await page.getByRole('button', { name: 'Cancel' }).click();

    await newTree(page);
    await openDock(page);
    // The edit form. A drag past the edge stops at the edge of the window.
    await page.getByTitle('Edit the name and dates').click();
    await shot(page, 'edit-centre');
    await expectMovedBy(page, modal, { x: -200, y: 60 });
    await shot(page, 'edit-moved');
    // A press outside the form does not close it.
    await page.mouse.click(1000, 700);
    expect(await modal.isVisible()).toBe(true);
    await dragTitle(page, modal, { x: 5000, y: 5000 });
    const window = page.viewportSize()!;
    const edge = await boxOf(modal);
    expect(Math.round(edge.x + edge.width)).toBe(window.width - 4);
    expect(Math.round(edge.y + edge.height)).toBe(window.height - 4);
    await shot(page, 'edit-at-edge');
    // The next open starts in the centre again.
    const moved = await boxOf(modal);
    await page.getByRole('button', { name: 'Cancel' }).click();
    await page.getByTitle('Edit the name and dates').click();
    const again = await boxOf(modal);
    expect(again.x).toBeLessThan(moved.x);
    expect(Math.round(again.x + again.width / 2)).toBe(window.width / 2);
    await page.getByRole('button', { name: 'Cancel' }).click();

    // An ask.
    await page.goto(new URL('/', page.url()).toString());
    await page.getByRole('button', { name: 'More for Esimerkin suku' }).click();
    await page.getByRole('menuitem', { name: 'Delete…' }).click();
    const ask = page.getByRole('alertdialog');
    await expectMovedBy(page, ask, { x: 120, y: 100 });
    await shot(page, 'ask-moved');
  });
});
