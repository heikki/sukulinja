// Find person in the corner of the chart: a button that changes into the search
// field, and back after a pick or Esc. ⌘F closes an open corner popover, and
// does nothing under a modal.

import { afterAll, expect, test } from 'bun:test';

import { closeBrowser, shot, withApp } from './app';
import { addRelative, newTree, openList } from './steps';

afterAll(closeBrowser);

test('the corner search opens from its button and selects whom it finds', async () => {
  await withApp(async ({ page }) => {
    await newTree(page);
    await addRelative(page, 'Matti', 'Add father…', ['Juho', 'Esimerkki']);
    const button = page.getByRole('button', { name: 'Find person' });
    const field = page.getByRole('combobox');
    expect(await field.count()).toBe(0);
    await shot(page, 'find-person-button');

    await button.click();
    await field.fill('Juho');
    await shot(page, 'find-person-open');
    await page.getByRole('option', { name: 'Juho Esimerkki' }).click();
    await page.waitForURL(/sel=2/);
    await button.waitFor();
    expect(await field.count()).toBe(0);

    // ⌘F opens it with the cursor in it. Esc clears the query. A second Esc
    // shows the button again, with the focus, so Enter opens it again.
    await page.keyboard.press('ControlOrMeta+f');
    await page.keyboard.type('Matti');
    await page.getByRole('option', { name: 'Matti Esimerkki' }).waitFor();
    await page.keyboard.press('Escape');
    expect(await page.getByRole('option').count()).toBe(0);
    await page.keyboard.press('Escape');
    await button.waitFor();
    await page.keyboard.press('Enter');
    await field.waitFor();
  });
});

test('⌘F closes a corner popover, but waits under a modal', async () => {
  await withApp(async ({ page }) => {
    await newTree(page);
    const field = page.getByRole('combobox');
    const settings = page.getByRole('group', { name: 'Settings' });

    await page.getByRole('button', { name: 'Settings' }).click();
    await settings.waitFor();
    await page.keyboard.press('ControlOrMeta+f');
    await settings.waitFor({ state: 'detached' });
    await page.keyboard.type('Matti');
    await page.getByRole('option', { name: 'Matti Esimerkki' }).waitFor();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Find person' }).waitFor();

    // The Volume picker is a modal over the lists, so ⌘F changes neither.
    await openList(page, 'Volumes');
    await page.getByRole('button', { name: 'Add volumes…' }).click();
    const picker = page.getByRole('dialog', { name: 'Add volumes' });
    await picker.waitFor();
    await page.keyboard.press('ControlOrMeta+f');
    await shot(page, 'find-person-under-modal');
    expect(await field.count()).toBe(0);
    expect(await picker.isVisible()).toBe(true);

    // After the picker closes, ⌘F closes the lists for the search.
    await page.keyboard.press('Escape');
    await picker.waitFor({ state: 'detached' });
    const lists = page.getByRole('tab', { name: 'Volumes' });
    expect(await lists.isVisible()).toBe(true);
    await page.keyboard.press('ControlOrMeta+f');
    await lists.waitFor({ state: 'detached' });
    await field.waitFor();
    await shot(page, 'find-person-over-lists');
  });
});
