// People here next to the Scan viewer. The test zooms in away from an entry.
// Then a click on its person moves the view to the Box of the entry. A Box
// that is wider than the stage makes the view zoom out.

import { afterAll, test } from 'bun:test';

import type { Locator, Page } from 'playwright';

import { closeBrowser, shot, withApp } from './app';
import { newTree, openJuvaVolume, rightClickLine } from './steps';

afterAll(closeBrowser);

// True when the whole element is on the stage of the Scan viewer.
async function onStage(page: Page, element: Locator) {
  const stage = await page.locator('sl-scan-viewer .stage').boundingBox();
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
    throw new Error(`the Box is not ${shown ? 'on' : 'off'} the stage`);
  }
  await page.waitForTimeout(100);
  await waitOnStage(page, element, shown, tries - 1);
}

test('a click in People here moves a zoomed view to the entry', async () => {
  await withApp(async ({ page }) => {
    await newTree(page);
    await openJuvaVolume(page, 'Syntyneiden ja kastettujen luettelot');
    await rightClickLine(page, 1, 4);
    await page.getByRole('menuitem', { name: 'New entry' }).click();
    await page.getByLabel('Born').fill('3.3.1795');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    const entry = page.locator('[data-own]');
    await entry.waitFor();

    // A zoom in at the right edge of the page.
    const scan = page.getByRole('img', { name: 'Image 1' });
    const at = await scan.boundingBox();
    if (at === null) throw new Error('Image 1 is not shown');
    await page.mouse.move(at.x + at.width - 5, at.y + at.height / 2);
    await page.mouse.wheel(0, -1600);
    await waitOnStage(page, entry, false);
    await shot(page, 'people-here-zoomed');

    await page
      .locator('sl-scan-people')
      .getByRole('button', { name: /Matti Esimerkki/ })
      .click();
    await waitOnStage(page, entry, true);
    await shot(page, 'people-here-revealed');

    // In a narrow window, the Box is wider than the stage. A click zooms out
    // until it fits.
    await page.setViewportSize({ width: 900, height: 800 });
    await waitOnStage(page, entry, false);
    await shot(page, 'people-here-too-wide');
    await page
      .locator('sl-scan-people')
      .getByRole('button', { name: /Matti Esimerkki/ })
      .click();
    await waitOnStage(page, entry, true);
    await shot(page, 'people-here-fitted');
  });
});
