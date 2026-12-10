// Only its own edge and rail open and close the details dock. A selection,
// Space, and a Space typed in its header do not. The dock and its sections keep
// their open state across a reload.

import { afterAll, expect, test } from 'bun:test';

import { closeBrowser, withApp } from './app';
import { boxOf, importTree, newTree, openDock, steady } from './steps';

afterAll(closeBrowser);

test('only the dock opens and closes itself', async () => {
  await withApp(async ({ page }) => {
    await newTree(page);
    const open = page.locator('sl-side-dock[open]');

    // A selection leaves it closed, and Space on the chart does nothing.
    await boxOf(page, 'Matti').click();
    await page.keyboard.press(' ');
    expect(await open.count()).toBe(0);

    // A Space typed into the name form in its header keeps it open.
    await openDock(page);
    await page.getByTitle('Edit the name and dates').click();
    await page.getByLabel('Given names').pressSequentially(' Juhani');
    expect(await page.getByLabel('Given names').inputValue()).toBe(
      'Matti Juhani'
    );
    expect(await open.count()).toBe(1);
    await page.keyboard.press('Escape');

    // It is open again after a reload, as before. Its sections are also as
    // before, so Facts is open.
    const panel = page.locator('sl-person-panel');
    await panel.getByRole('button', { name: 'Facts', expanded: false }).click();
    await page.reload();
    await open.waitFor();
    await panel
      .getByRole('button', { name: 'Facts', expanded: true })
      .waitFor();

    // A drag of its edge widens it and keeps it open.
    const edge = page.getByRole('button', { name: 'Hide the details' });
    const before = await page.locator('sl-side-dock').boundingBox();
    const grip = await edge.boundingBox();
    if (before === null || grip === null) throw new Error('no dock');
    await page.mouse.move(grip.x + grip.width / 2, grip.y + 100);
    await page.mouse.down();
    await page.mouse.move(grip.x + 60, grip.y + 100, { steps: 5 });
    await page.mouse.up();
    const after = await page.locator('sl-side-dock').boundingBox();
    expect(after?.width).toBeGreaterThan(before.width + 50);
    expect(await open.count()).toBe(1);

    // A click on its edge closes it, and it stays closed after a reload.
    await edge.click();
    await page.locator('sl-side-dock:not([open])').waitFor();
    await page.reload();
    await page.locator('sl-side-dock:not([open])').waitFor();
    expect(await open.count()).toBe(0);
  });
});

test('the chart is where it was left beside the open dock', async () => {
  await withApp(async ({ page }) => {
    await newTree(page);
    await openDock(page);
    // A drag after the dock slid open, then a wait for the settle.
    await steady(page, page.locator('.canvas'));
    const canvas = await page.locator('.canvas').boundingBox();
    if (canvas === null) throw new Error("the chart isn't shown");
    await page.mouse.move(canvas.x + 300, canvas.y + 300);
    await page.mouse.down();
    await page.mouse.move(canvas.x + 400, canvas.y + 350, { steps: 10 });
    await page.mouse.up();
    await page.waitForURL(/pan=/);
    await steady(page, boxOf(page, 'Matti'));
    const left = await boxOf(page, 'Matti').boundingBox();

    await page.reload();
    await page.locator('sl-side-dock[open]').waitFor();
    await steady(page, boxOf(page, 'Matti'));
    expect(await boxOf(page, 'Matti').boundingBox()).toEqual(left);
  });
});

test('the closed dock shows the name and the years', async () => {
  await withApp(async ({ page }) => {
    await importTree(page, 'myheritage-export.ged');
    const rail = page.locator('sl-side-dock:not([open]) [slot="rail"]');
    await rail.waitFor();
    expect(await rail.innerText()).toBe('Matti Esimerkki 1780');
  });
});
