// Entries that the Scan viewer makes, edits and deletes (ADR-0026, ADR-0033).
//
// - A baptism with a corrected date. The tree gets the change only when its box
//   is ticked. A Fact that the baptism supported stops when its box is
//   unticked.
// - A marriage that names the couple.
// - A delete.
// - A move of a saved Entry to the next Image, from the menu of that Image,
//   also during an edit.
// - A household line that names a new father. The pick puts him in the tree.

import { Database } from 'bun:sqlite';
import { afterAll, test } from 'bun:test';

import type { Page } from 'playwright';

import { closeBrowser, shot, withApp } from './app';
import {
  addRelative,
  boxOf,
  newTree,
  openJuvaVolume,
  openSection,
  rightClickLine
} from './steps';

afterAll(closeBrowser);

// A new marriage on line 3 of the page, with the pick of its other person open.
async function chooseInMarriage(page: Page) {
  await rightClickLine(page, 2, 3);
  await page.getByRole('menuitem', { name: 'New entry' }).click();
  await page.getByLabel('Kind of entry').selectOption({ label: 'Marriage' });
  await page.getByRole('button', { name: 'Choose…' }).click();
}

test('a baptism is corrected and a marriage made and deleted', async () => {
  await withApp(async ({ page }) => {
    await newTree(page);
    await addRelative(page, 'Matti', 'Add spouse…', ['Liisa', 'Keksitty']);
    await boxOf(page, 'Matti').click();
    await openJuvaVolume(page, 'Syntyneiden ja kastettujen luettelot');

    // His baptism, on the first line of the first page.
    await rightClickLine(page, 1, 1);
    await page.getByRole('menuitem', { name: 'New entry' }).click();
    await page.getByLabel('Born').fill('3.3.1795');
    await page.getByLabel('Baptised').fill('5.3.1795');
    await page.getByRole('button', { name: 'Save', exact: true }).click();

    // The book gives the 6th. The change of the Christening shows, unticked.
    const entry = page.locator('[data-own]');
    await entry.click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Edit', exact: true }).click();
    await page.getByLabel('Baptised').fill('6.3.1795');
    const change = page.getByLabel(
      'Change fact: Christening 5.3.1795 → 6.3.1795'
    );
    await change.waitFor();
    if (await change.isChecked()) throw new Error('a change starts unticked');
    await change.check();
    // The Birth that it supports keeps it as a source, unless unticked.
    const keep = page.getByLabel('Source for: Birth 3.3.1795');
    if (!(await keep.isChecked())) throw new Error('a source starts kept');
    await keep.uncheck();
    await shot(page, 'entries-edit');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await change.waitFor({ state: 'detached' });

    // After the untick, it is not a source. It shows again as a match.
    await entry.click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Edit', exact: true }).click();
    await page.getByLabel('Source for: Birth 3.3.1795').waitFor();
    if ((await page.locator('li[data-kept]').count()) !== 1) {
      throw new Error('only the Christening is still a kept source');
    }
    // During the edit, ↓ does not step to another source, and does not ask.
    await page.locator('sl-scan-viewer').focus();
    await page.keyboard.press('ArrowDown');
    if (await page.getByText('Discard unsaved changes?').isVisible()) {
      throw new Error('an arrow asked to save the box');
    }
    // → shows the next Image with no question. The pane names the Image of the
    // Box. Esc goes back to it, and the edit stays.
    const image = page.getByLabel('Image', { exact: true });
    await page.keyboard.press('ArrowRight');
    const away = page.getByText('Box on Image 1');
    await away.waitFor();
    if ((await image.inputValue()) !== '2') {
      throw new Error('an arrow did not step during the edit');
    }
    await shot(page, 'entry-box-away');
    await page.keyboard.press('Escape');
    await away.waitFor({ state: 'detached' });
    if ((await image.inputValue()) !== '1') {
      throw new Error('Esc did not go back to the box');
    }
    await page.getByRole('heading', { name: 'Edit entry' }).waitFor();
    // A close asks first. Keep editing stays.
    await page.getByRole('button', { name: 'Close the viewer' }).click();
    const ask = page.getByRole('alertdialog', {
      name: 'Discard unsaved changes?'
    });
    await ask.waitFor();
    await shot(page, 'leave-ask');
    await ask.getByRole('button', { name: 'Cancel' }).click();
    await ask.waitFor({ state: 'detached' });
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();

    // The marriage of the couple on the next page. Matti, a man, starts as its
    // groom. The test chooses his wife as the bride.
    await page.getByRole('button', { name: 'Next image' }).click();
    // A Cancel of the pane also closes the open pick of a person.
    await chooseInMarriage(page);
    const bride = page.getByRole('menuitem', { name: /Liisa Keksitty$/ });
    await bride.waitFor();
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await bride.waitFor({ state: 'detached' });
    await chooseInMarriage(page);
    await bride.click();
    await page.getByLabel('Married').fill('1.6.1820');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    const people = page.locator('sl-scan-people');
    await people.getByText('Liisa Keksitty').waitFor();
    await shot(page, 'entries-marriage');

    // After the delete, it does not name Liisa.
    await entry.click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Delete entry' }).click();
    // It also names other people, so the viewer asks first.
    await page
      .getByText('The entry and all 2 citations of it are deleted.')
      .waitFor();
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await people.getByText('Liisa Keksitty').waitFor({ state: 'detached' });

    // The tree has the corrected Christening.
    await page.keyboard.press('Escape');
    await openSection(page, 'Facts');
    const events = page.locator('sl-person-panel');
    await events
      .getByRole('button', { name: /^Christening 6\.3\.1795/ })
      .waitFor();
  });
});

test("a baptism's kind and child show as saved, and changing them saves a new entry", async () => {
  await withApp(async ({ page }) => {
    await newTree(page);
    await boxOf(page, 'Matti').click();
    await openJuvaVolume(page, 'Syntyneiden ja kastettujen luettelot');
    await rightClickLine(page, 1, 1);
    await page.getByRole('menuitem', { name: 'New entry' }).click();
    await page.getByLabel('Born').fill('3.3.1795');
    await page.getByRole('button', { name: 'Save', exact: true }).click();

    const entry = page.locator('[data-own]');
    await entry.click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Edit', exact: true }).click();
    // Its saved kind and child, each with Change….
    await page.getByRole('button', { name: 'Change kind' }).waitFor();
    await page.getByRole('button', { name: /^Change Matti/ }).waitFor();
    await shot(page, 'entry-lock-locked');

    // Another kind saves a new entry in place of the old entry.
    await page.getByRole('button', { name: 'Change kind' }).click();
    await page.getByLabel('Kind of entry').selectOption({ label: 'Burial' });
    await shot(page, 'entry-lock-kind');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.getByRole('heading', { name: 'Edit entry' }).waitFor({
      state: 'detached'
    });
  });
});

test("a marriage's couple unlinked in the tree is said so, and offered no Marriage", async () => {
  await withApp(async ({ page, dataDir }) => {
    await newTree(page);
    await addRelative(page, 'Matti', 'Add spouse…', ['Liisa', 'Keksitty']);
    await boxOf(page, 'Matti').click();
    await openJuvaVolume(page, 'Syntyneiden ja kastettujen luettelot');
    await page.getByRole('button', { name: 'Next image' }).click();
    await rightClickLine(page, 2, 3);
    await page.getByRole('menuitem', { name: 'New entry' }).click();
    await page.getByLabel('Kind of entry').selectOption({ label: 'Marriage' });
    await page.getByRole('button', { name: 'Choose…' }).click();
    await page.getByRole('menuitem', { name: /Liisa Keksitty$/ }).click();
    await page.getByLabel('Married').fill('1.6.1820');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.locator('sl-scan-people').getByText('Liisa Keksitty').waitFor();

    // The couple without a link in the tree, as at other places in the app. The
    // chart has no unlink that cuts the tree in two.
    const [dbPath] = await Array.fromAsync(
      new Bun.Glob('*/db.sqlite').scan({ cwd: dataDir, absolute: true })
    );
    const db = new Database(dbPath);
    db.run('UPDATE families SET wife_id = NULL');
    db.close();
    await page.reload();

    await page.locator('[data-own]').click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Edit', exact: true }).click();
    await page
      .getByText(
        "Matti Esimerkki and Liisa Keksitty aren't a couple in the tree"
      )
      .waitFor();
    await shot(page, 'entry-lock-not-couple');
  });
});

test('a saved entry moves to the next image, and its page follows the image', async () => {
  await withApp(async ({ page }) => {
    await newTree(page);
    await boxOf(page, 'Matti').click();
    await openJuvaVolume(page, 'Syntyneiden ja kastettujen luettelot');
    await rightClickLine(page, 1, 1);
    await page.getByRole('menuitem', { name: 'New entry' }).click();
    await page.getByLabel('Born').fill('3.3.1795');
    await page.getByLabel('Page').fill('143');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.locator('[data-own]').waitFor();

    // During an edit, the next image shows with no question. The line over
    // the form moves the box there.
    await page.locator('[data-own]').click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Edit', exact: true }).click();
    await page.getByRole('button', { name: 'Next image' }).click();
    await page.getByText('Box on Image 1').waitFor();
    await rightClickLine(page, 2, 2);
    if ((await page.getByRole('menuitem', { name: /^Move/ }).count()) > 0) {
      throw new Error('the menu still moves the box');
    }
    await shot(page, 'move-menu');
    await page.keyboard.press('Escape');
    await shot(page, 'move-here-line');
    await page.getByRole('button', { name: 'Move here' }).click();

    // The next image has no known page, so the typed page goes.
    await page.getByText('Box on Image 1').waitFor({ state: 'detached' });
    if ((await page.getByLabel('Page').inputValue()) !== '') {
      throw new Error('the old page stayed on the moved entry');
    }
    await shot(page, 'move-entry-pane');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.getByRole('heading', { name: 'Edit entry' }).waitFor({
      state: 'detached'
    });
    // The viewer stays on the entry, on its new image.
    await page.locator('[data-own]').waitFor();
    const image = page.getByLabel('Image', { exact: true });
    if ((await image.inputValue()) !== '2') {
      throw new Error('the viewer went back to the old image');
    }

    // A second move goes the same way.
    await page.locator('[data-own]').click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Edit', exact: true }).click();
    await page.getByRole('button', { name: 'Next image' }).click();
    await page.getByText('Box on Image 2').waitFor();
    await page.getByRole('button', { name: 'Move here' }).click();
    await page.getByText('Box on Image 2').waitFor({ state: 'detached' });
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.getByRole('heading', { name: 'Edit entry' }).waitFor({
      state: 'detached'
    });
    await page.locator('[data-own]').waitFor();
    if ((await image.inputValue()) !== '3') {
      throw new Error('the entry did not move to image 3');
    }
  });
});

test('a household line names a new father of the Selected person, who goes into the tree', async () => {
  await withApp(async ({ page }) => {
    await newTree(page);
    await boxOf(page, 'Matti').click();
    await openJuvaVolume(page, 'Pää- ja rippikirjat (1790-1796)');
    await rightClickLine(page, 1, 2);
    await page.getByRole('menuitem', { name: 'New entry' }).click();

    // The line is his father's. The pick makes the father, as in Photos.
    await page
      .getByRole('button', { name: 'Take Matti Esimerkki out' })
      .click();
    await page.getByRole('button', { name: 'Choose…' }).click();
    await shot(page, 'new-relative-pick');
    await page.getByRole('menuitem', { name: 'New father…' }).click();
    await page.getByLabel('Given names').fill('Juho');
    await page.getByLabel('Surname').fill('Esimerkki');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await page
      .getByRole('button', { name: 'Take Juho Esimerkki out' })
      .waitFor();
    await shot(page, 'new-relative-named');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.locator('sl-scan-people').getByText('Juho Esimerkki').waitFor();

    // The father is in the tree, and the viewer is on the same Image.
    await page.keyboard.press('Escape');
    await boxOf(page, 'Juho').waitFor();
  });
});
