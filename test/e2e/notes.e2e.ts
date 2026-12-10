// Notes in the person panel. An imported note in HTML shows with its bold text
// and its link. The test adds a note to the person, edits it, adds a note to a
// Fact from the menu of the Fact, and deletes a note.

import { afterAll, expect, test } from 'bun:test';

import { closeBrowser, shot, withApp } from './app';
import { importTree, openSection } from './steps';

afterAll(closeBrowser);

test('notes of a person and of a Fact are shown, added, edited and deleted', async () => {
  await withApp(async ({ page }) => {
    await importTree(page, 'notes.ged');
    await page
      .locator('sl-side-dock .rail')
      .filter({ hasText: 'Matti Esimerkki' })
      .click();
    await openSection(page, 'Facts');
    await openSection(page, 'Notes');
    const panel = page.locator('sl-person-panel');

    const link = panel.getByRole('link', {
      name: 'https://digi.kansalliskirjasto.fi/sanomalehti/binding/1?page=3'
    });
    await link.waitFor();
    await panel
      .getByText('Uutinen Esimerkkilehdessä 09.10.1913', { exact: true })
      .waitFor();
    await panel.getByText('Vihitty kotona.').waitFor();
    await panel
      .getByRole('link', {
        name: 'http://hiski.genealogia.fi/hiski/esim?fi+0332+kastetut+1'
      })
      .waitFor();
    // The fold of Notes slides open in 200 ms.
    await page.waitForTimeout(300);
    await shot(page, 'notes-shown');

    // A new note of the person.
    await panel.getByRole('button', { name: 'Add note' }).click();
    await panel
      .getByRole('textbox', { name: 'Note' })
      .fill('Muutti Mikkeliin 1910.');
    await shot(page, 'notes-add');
    await panel.getByRole('button', { name: 'Save' }).click();
    const added = panel.getByText('Muutti Mikkeliin 1910.');
    await added.waitFor();

    // An edit of the note.
    await added.click({ button: 'right' });
    await panel.getByRole('menuitem', { name: 'Edit note' }).click();
    await panel
      .getByRole('textbox', { name: 'Note' })
      .fill('Muutti Mikkeliin 1911.');
    await panel.getByRole('button', { name: 'Save' }).click();
    await panel.getByText('Muutti Mikkeliin 1911.').waitFor();

    // The form edits a note in HTML as plain text.
    await link.click({ button: 'right' });
    await panel.getByRole('menuitem', { name: 'Edit note' }).click();
    expect(
      await panel.getByRole('textbox', { name: 'Note' }).inputValue()
    ).toStartWith('Uutinen Esimerkkilehdessä 09.10.1913\n"Mies pudonnut');
    await shot(page, 'notes-edit-html');
    await panel.getByRole('button', { name: 'Cancel' }).click();

    // A note of the death, from the menu of the Fact.
    await panel
      .getByRole('button', { name: /^Death 9\.10\.1913/ })
      .click({ button: 'right' });
    await panel.getByRole('menuitem', { name: 'Add note' }).click();
    await panel.getByRole('dialog').getByText('Add note to death').waitFor();
    await panel
      .getByRole('textbox', { name: 'Note' })
      .fill('Haudattu Juvalle.');
    await panel.getByRole('button', { name: 'Save' }).click();
    await panel.getByText('Haudattu Juvalle.').waitFor();
    await shot(page, 'notes-fact-added');

    // Delete asks first.
    await panel.getByText('Muutti Mikkeliin 1911.').click({ button: 'right' });
    await panel.getByRole('menuitem', { name: 'Delete note' }).click();
    const ask = panel.getByRole('alertdialog');
    await ask.getByText('Delete note?').waitFor();
    await shot(page, 'notes-delete-asked');
    await ask.getByRole('button', { name: 'Delete' }).click();
    await panel
      .getByText('Muutti Mikkeliin 1911.')
      .waitFor({ state: 'detached' });
  });
});
