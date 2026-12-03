// Vision Match in the Scan viewer (ADR-0029), with a vision model that finds
// the person on the requested Image. The test locates the estimate of a
// MyHeritage export, and undoes it.

import { afterAll, expect, test } from 'bun:test';

import { closeBrowser, shot, withApp } from './app';
import { importTree, openJuvaVolume, turnAssistantOn } from './steps';
import { findsOn } from './vision';

afterAll(closeBrowser);

// The rippikirja reference of Matti gives page 12, so his Estimate is on Image
// 12.
test('an estimate is located on its Image, and undone', async () => {
  await withApp(
    async ({ page }) => {
      await importTree(page, 'myheritage-export.ged');
      await turnAssistantOn(page);
      await openJuvaVolume(page, 'Pää- ja rippikirjat (1790-1796)');
      await page.getByLabel('Image', { exact: true }).fill('12');
      await page.keyboard.press('Enter');
      const people = page.locator('sl-scan-people');
      await people.getByText('Estimates', { exact: true }).waitFor();

      await page
        .getByRole('img', { name: 'Image 12' })
        .click({ button: 'right', position: { x: 600, y: 500 } });
      await page
        .getByRole('menuitem', { name: /^Locate estimates on this Image/ })
        .click();
      // Its page numbers are not checked, so it asks first.
      await page.getByRole('alertdialog').waitFor();
      await shot(page, 'vision-unchecked-asked');
      await page.getByRole('button', { name: 'Locate', exact: true }).click();
      await page.getByText('Found 1 of 1').waitFor();
      await people.getByText('Matches', { exact: true }).waitFor();
      await shot(page, 'vision-found');

      await page.getByRole('button', { name: 'Undo all' }).click();
      await people.getByText('Estimates', { exact: true }).waitFor();
      await shot(page, 'vision-undone');
    },
    { vision: findsOn(12) }
  );
});

// After the confirm, the Match is a Citation of the Image (ADR-0016). From then
// on, its Entry can be edited or deleted.
test('a located estimate is confirmed', async () => {
  await withApp(
    async ({ page }) => {
      await importTree(page, 'myheritage-export.ged');
      await turnAssistantOn(page);
      await openJuvaVolume(page, 'Pää- ja rippikirjat (1790-1796)');
      await page.getByLabel('Image', { exact: true }).fill('12');
      await page.keyboard.press('Enter');
      const people = page.locator('sl-scan-people');
      await people.getByText('Estimates', { exact: true }).waitFor();
      await page
        .getByRole('img', { name: 'Image 12' })
        .click({ button: 'right', position: { x: 600, y: 500 } });
      await page
        .getByRole('menuitem', { name: /^Locate estimates on this Image/ })
        .click();
      // Its page numbers are not checked, so it asks first.
      await page.getByRole('button', { name: 'Locate', exact: true }).click();
      // Before the Match comes, the button of Matti selects his Estimate.
      await people.getByText('Matches', { exact: true }).waitFor();
      await people.getByRole('button', { name: /Matti Esimerkki/ }).click();

      // Confirm opens the card of an Entry next to the scan. Discard asks at
      // the location of the menu. The test cancels both.
      const own = page.locator('[data-own]');
      await own.click({ button: 'right' });
      await page.getByRole('menuitem', { name: 'Confirm' }).click();
      const card = page.locator('sl-scan-entry');
      await card.getByText('Confirm match').waitFor();
      await shot(page, 'vision-edit-box');
      await page.getByRole('button', { name: 'Cancel', exact: true }).click();
      await card.waitFor({ state: 'detached' });
      await own.click({ button: 'right' });
      await page.getByRole('menuitem', { name: 'Discard' }).click();
      await page.getByText('Discard match?').waitFor();
      await shot(page, 'vision-discard-asked');
      await page.getByRole('button', { name: 'Cancel', exact: true }).click();
      await page.getByText('Discard match?').waitFor({ state: 'detached' });

      await own.click({ button: 'right' });
      await page.getByRole('menuitem', { name: 'Confirm' }).click();
      await card.getByText('Confirm match').waitFor();
      await page.getByRole('button', { name: 'Save', exact: true }).click();
      await people.getByText('Matches', { exact: true }).waitFor({
        state: 'detached'
      });
      // The Box stays in its edit until the save ends. A right-click before
      // that gets the menu of the edit.
      await card.waitFor({ state: 'detached' });
      await own.click({ button: 'right' });
      expect(await page.getByRole('menuitem').allInnerTexts()).toEqual([
        'Edit',
        'Delete',
        'Add reminder…'
      ]);
    },
    { vision: findsOn(12) }
  );
});
