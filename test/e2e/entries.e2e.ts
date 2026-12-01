// Entries made, edited and deleted in the Scan viewer (ADR-0026, ADR-0033):
// a baptism whose date is corrected, the change offered to the tree but
// taken only when ticked, and a Fact it supported let go when unticked; a marriage naming the couple; and a deletion.

import { Database } from 'bun:sqlite';
import { afterAll, test } from 'bun:test';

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

    // The book says the 6th: the Christening's change is offered, unticked.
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
    // The Birth it supports is kept as a source unless unticked.
    const keep = page.getByLabel('Source for: Birth 3.3.1795');
    if (!(await keep.isChecked())) throw new Error('a source starts kept');
    await keep.uncheck();
    await shot(page, 'entries-edit');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await change.waitFor({ state: 'detached' });

    // Unticked, it no longer is: offered again as a match.
    await entry.click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Edit', exact: true }).click();
    await page.getByLabel('Source for: Birth 3.3.1795').waitFor();
    if ((await page.locator('li[data-kept]').count()) !== 1) {
      throw new Error('only the Christening is still a kept source');
    }
    // While it's edited, the arrows don't step off the Image, nor ask to.
    await page.locator('sl-scan-viewer').focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowDown');
    const image = page.getByLabel('Image', { exact: true });
    if ((await image.inputValue()) !== '1') {
      throw new Error('an arrow stepped while a box was edited');
    }
    if (await page.getByText('Discard unsaved changes?').isVisible()) {
      throw new Error('an arrow asked to save the box');
    }
    // A way out asks first, as other steps are asked; Keep editing stays.
    await page.getByRole('button', { name: 'Next image' }).click();
    const ask = page.getByRole('alertdialog', {
      name: 'Discard unsaved changes?'
    });
    await ask.waitFor();
    await shot(page, 'leave-ask');
    await ask.getByRole('button', { name: 'Cancel' }).click();
    await ask.waitFor({ state: 'detached' });
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();

    // The couple's marriage on the next page. Matti, a man, starts as its
    // groom; his wife is chosen as the bride.
    await page.getByRole('button', { name: 'Next image' }).click();
    await rightClickLine(page, 2, 3);
    await page.getByRole('menuitem', { name: 'New entry' }).click();
    await page.getByLabel('Kind of entry').selectOption({ label: 'Marriage' });
    await page.getByRole('button', { name: 'Choose…' }).click();
    await page.getByRole('menuitem', { name: /Liisa Keksitty$/ }).click();
    await page.getByLabel('Married').fill('1.6.1820');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    const people = page.locator('sl-scan-people');
    await people.getByText('Liisa Keksitty').waitFor();
    await shot(page, 'entries-marriage');

    // Deleted, it no longer names Liisa.
    await entry.click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Delete entry' }).click();
    // It names others too, so the viewer asks first.
    await page
      .getByText('The entry and all 2 citations of it are deleted.')
      .waitFor();
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await people.getByText('Liisa Keksitty').waitFor({ state: 'detached' });

    // The tree took the corrected Christening.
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
    // Its kind and child as saved, each with Change….
    await page.getByRole('button', { name: 'Change kind' }).waitFor();
    await page.getByRole('button', { name: /^Change Matti/ }).waitFor();
    await shot(page, 'entry-lock-locked');

    // Another kind saves a new entry in place of the old one.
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

    // The couple unlinked in the tree, as elsewhere in the app (the chart
    // offers no unlinking that cuts the tree in two).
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
