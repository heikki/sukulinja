// Facts in the Facts section of the person panel. The test adds a Fact, gets a
// refusal for an unreadable date, gets an earlier place as a suggestion, edits
// a Fact and deletes it.

import { afterAll, test } from 'bun:test';

import type { Page } from 'playwright';

import { closeBrowser, shot, withApp } from './app';
import { newTree, openJuvaVolume, openSection } from './steps';

afterAll(closeBrowser);

// The menu of the Fact and one of its items. With `name`, it saves a screenshot
// of the open menu.
async function factMenu(page: Page, row: string, item: string, name = '') {
  const panel = page.locator('sl-person-panel');
  await panel.getByRole('button', { name: row }).click({ button: 'right' });
  const choice = panel.getByRole('menuitem', { name: item });
  await choice.waitFor();
  if (name !== '') await shot(page, name);
  await choice.click();
}

test('a fact is added, edited and deleted in Facts', async () => {
  await withApp(async ({ page }) => {
    await newTree(page);
    await page
      .locator('sl-side-dock .rail')
      .filter({ hasText: 'Matti Esimerkki' })
      .click();
    await openSection(page, 'Facts');
    const panel = page.locator('sl-person-panel');

    await panel.getByRole('button', { name: 'Add fact' }).click();
    await panel.getByLabel('Date').fill('3.3.1795');
    await panel.getByLabel('Place').fill('Esimerkkilä, Juva');
    await panel.getByRole('button', { name: 'Save' }).click();
    const birth = panel.getByRole('button', {
      name: 'Birth 3.3.1795 · Esimerkkilä, Juva'
    });
    await birth.waitFor();

    // The form refuses a date that it cannot read, and stays open.
    await panel.getByRole('button', { name: 'Add fact' }).click();
    await panel
      .getByRole('dialog')
      .getByLabel('Kind')
      .selectOption({ label: 'Death' });
    await panel.getByLabel('Date').fill('31.2.1850x');
    // The earlier place shows as a suggestion, and the test takes it.
    await panel.getByLabel('Place').fill('Esim');
    await panel.getByRole('option', { name: 'Esimerkkilä, Juva' }).click();
    await panel.getByRole('button', { name: 'Save' }).click();
    await panel.getByText(/^Write the date like this/).waitFor();
    await shot(page, 'facts-refused');
    await panel.getByLabel('Date').fill('1850');
    await panel.getByRole('button', { name: 'Save' }).click();
    await panel
      .getByRole('button', { name: 'Death 1850 · Esimerkkilä, Juva' })
      .waitFor();

    await factMenu(
      page,
      'Birth 3.3.1795 · Esimerkkilä, Juva',
      'Edit',
      'facts-menu'
    );
    await shot(page, 'facts-edit');
    await panel.getByLabel('Date').fill('4.3.1795');
    await panel.getByRole('button', { name: 'Save' }).click();
    const edited = panel.getByRole('button', {
      name: 'Birth 4.3.1795 · Esimerkkilä, Juva'
    });
    await edited.waitFor();

    // The keyboard also opens it, and Esc closes it.
    await edited.focus();
    await page.keyboard.press('Shift+F10');
    await panel.getByRole('menuitem', { name: 'Edit' }).waitFor();
    await page.keyboard.press('Escape');
    await panel.getByRole('menuitem', { name: 'Edit' }).waitFor({
      state: 'detached'
    });

    // Delete is in the menu and asks first. Cancel keeps the Fact.
    await factMenu(page, 'Birth 4.3.1795 · Esimerkkilä, Juva', 'Delete');
    const ask = panel.getByRole('alertdialog');
    await ask.getByText('Delete birth?').waitFor();
    await shot(page, 'facts-delete-asked');
    await ask.getByRole('button', { name: 'Cancel' }).click();
    await edited.waitFor();
    await factMenu(page, 'Birth 4.3.1795 · Esimerkkilä, Juva', 'Delete');
    await panel
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Delete' })
      .click();
    await edited.waitFor({ state: 'detached' });
    await shot(page, 'facts-done');
  });
});

// The dock next to the Scan viewer. The menu of a Fact opens over the viewer,
// and gets the press.
test("a fact's menu is over the Scan viewer beside the dock", async () => {
  await withApp(async ({ page }) => {
    await newTree(page);
    await openJuvaVolume(page, 'Syntyneiden ja kastettujen luettelot');
    await openSection(page, 'Facts');
    const panel = page.locator('sl-person-panel');
    await panel.getByRole('button', { name: 'Add fact' }).click();
    await panel.getByLabel('Date').fill('1795');
    await panel.getByLabel('Place').fill('Esimerkkilä, Juva');
    await panel.getByRole('button', { name: 'Save' }).click();
    const birth = panel.getByRole('button', {
      name: 'Birth 1795 · Esimerkkilä, Juva'
    });
    const row = await birth.boundingBox();
    if (row === null) throw new Error('no fact row');
    await birth.click({
      button: 'right',
      position: { x: row.width - 8, y: row.height / 2 }
    });
    const edit = panel.getByRole('menuitem', { name: 'Edit' });
    await edit.waitFor();
    await shot(page, 'facts-menu-over-viewer');
    await edit.click();
    await panel.getByLabel('Date').waitFor();
  });
});
