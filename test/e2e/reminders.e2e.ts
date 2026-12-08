// Reminders on a person and on nothing, and their completion. Also the Changes
// list of the actions, which goes back to the person and can be cleared.

import { afterAll, expect, test } from 'bun:test';

import { closeBrowser, shot, withApp } from './app';
import { addRelative, fromBox, newTree, openList } from './steps';

afterAll(closeBrowser);

test('a reminder is written, done and deleted; the Changes cleared', async () => {
  await withApp(async ({ page }) => {
    await newTree(page);
    await addRelative(page, 'Matti', 'Add father…', ['Juho', 'Esimerkki']);

    // A Reminder on Juho, from his box. It is in a modal. Enter adds a line,
    // and the field grows with it.
    await fromBox(page, 'Juho', 'Add reminder…');
    const modal = page.getByRole('dialog', { name: 'Add a reminder' });
    const field = modal.getByLabel('Reminder text');
    const empty = await field.evaluate((el) => el.clientHeight);
    await field.pressSequentially('Find\nhis\nbaptism\nin\nJuva');
    expect(await field.evaluate((el) => el.clientHeight)).toBeGreaterThan(
      empty
    );
    await shot(page, 'reminders-add-modal');
    await field.fill('Find his baptism');
    expect(await field.evaluate((el) => el.clientHeight)).toBe(empty);
    await field.press('Meta+Enter');
    await modal.waitFor({ state: 'detached' });
    const list = page.locator('sl-reminders');
    await list.getByText('Find his baptism').waitFor();
    await list.getByText('Juho Esimerkki').first().waitFor();
    await shot(page, 'reminders-written');

    // A click on the text opens the same modal, with the text in it.
    await list.getByTitle('Edit').getByText('Find his baptism').click();
    const edit = page.getByRole('dialog', { name: 'Change the reminder' });
    await shot(page, 'reminders-edit-modal');
    await edit.getByLabel('Reminder text').fill('Find\nhis\nbirth\nin\nJuva');
    await edit.getByRole('button', { name: 'Save', exact: true }).click();
    await edit.waitFor({ state: 'detached' });

    // The field opens with the height of all its lines.
    await list
      .getByTitle('Edit')
      .getByText(/Find\s+his\s+birth/)
      .click();
    const editField = edit.getByLabel('Reminder text');
    const fits = await editField.evaluate(
      (el) => el.scrollHeight <= el.clientHeight
    );
    expect(fits).toBe(true);
    await editField.fill('Find his birth\nhttps://example.org/juva, page 12');
    await edit.getByRole('button', { name: 'Save', exact: true }).click();
    await edit.waitFor({ state: 'detached' });
    await list.getByText('Find his birth').waitFor();

    // A web address in the text is a link. A click opens a new window, not the
    // modal.
    const link = list.getByRole('link', { name: 'https://example.org/juva' });
    expect(await link.getAttribute('href')).toBe('https://example.org/juva');
    await shot(page, 'reminders-link');
    const popup = page.waitForEvent('popup');
    await link.click();
    await (await popup).close();
    expect(await edit.count()).toBe(0);

    // After done, it is hidden until All shows it.
    await list.getByRole('button', { name: 'Done', exact: true }).click();
    await list.getByText('Find his birth').waitFor({ state: 'detached' });
    await list.getByRole('button', { name: 'All', exact: true }).click();
    await shot(page, 'reminders-done-shown');
    await list.getByRole('button', { name: 'Done', exact: true }).click();
    await list.getByRole('button', { name: 'Delete', exact: true }).click();
    await list.getByText('Find his birth').waitFor({ state: 'detached' });

    // A Reminder on nothing, from the list itself.
    await list.getByRole('button', { name: 'Add reminder…' }).click();
    await shot(page, 'reminders-add-on-nothing');
    await page.getByLabel('Reminder text').fill('Order the Juva books');
    await list.getByRole('button', { name: 'Save', exact: true }).click();
    await list.getByText('Order the Juva books').waitFor();
    await shot(page, 'reminders-on-nothing');

    // The actions, newest first. A Change goes to its person.
    await page.getByRole('tab', { name: 'Changes' }).click();
    const changes = page.locator('sl-changes');
    await changes.getByText('Started the dataset').waitFor();
    await shot(page, 'reminders-changes');

    // The filter of the bar shows the Changes of one topic.
    const modes = changes.getByRole('group', { name: 'Changes shown' });
    await modes.getByRole('button', { name: 'Photos' }).click();
    await changes.getByText('No Changes of this kind.').waitFor();
    await modes.getByRole('button', { name: 'People' }).click();
    await changes
      .getByText('Started the dataset')
      .waitFor({ state: 'detached' });
    await shot(page, 'reminders-changes-people');
    await changes.getByRole('button', { name: /Added as father/ }).click();
    await page
      .locator('sl-side-dock .rail-heading')
      .filter({ hasText: 'Juho Esimerkki' })
      .waitFor({ state: 'attached' });

    await openList(page, 'Changes');
    await changes.getByRole('button', { name: 'Clear…' }).click();
    await page
      .getByRole('alertdialog', { name: 'Clear the Changes?' })
      .getByRole('button', { name: 'Clear', exact: true })
      .click();
    await changes.getByText('Nothing done here yet.').waitFor();
    expect(await changes.locator('button.row').count()).toBe(0);
  });
});
