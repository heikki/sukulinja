// The Volumes.
//
// - The Volume picker finds a parish in Astia that no source cites.
// - One of its Volumes goes on the Book list. Its download starts and stops. It
//   is removed from disk among all the books, and then removed from the list.
// - The books of another tree show under All trees.
// - The picker first shows the Volumes that the Facts of the Selected person
//   fit.
// - Over the Scan viewer, a wheel turn on the picker does not zoom the scan.

import { afterAll, expect, test } from 'bun:test';

import { closeBrowser, shot, withApp } from './app';
import {
  importTree,
  newTree,
  nextFrames,
  openJuvaVolume,
  openList,
  rightClickLine
} from './steps';

afterAll(closeBrowser);

test('a Volume of another parish is added, downloaded, removed and taken off', async () => {
  await withApp(async ({ page }) => {
    await newTree(page);
    await openList(page, 'Volumes');
    const list = page.locator('sl-volumes');
    await list.getByText('No sources here cite a Volume yet.').waitFor();

    // The picker finds it by its name, and its archive opens there.
    await list.getByRole('button', { name: 'Add volumes…' }).click();
    const picker = page.getByRole('dialog', { name: 'Add volumes' });
    await picker
      .getByRole('button', { name: '+ Find a parish in Astia' })
      .click();
    await picker.getByLabel('Parish in Astia').fill('Keksitty');
    await picker
      .getByRole('button', { name: 'Keksityn seurakunnan arkisto' })
      .click();
    // A remove of another parish of the install is possible.
    await picker.getByRole('button', { name: 'Remove parish' }).waitFor();
    await shot(page, 'volumes-picker-other');
    await picker
      .getByRole('button', { name: 'Add I Aa:1 Rippikirja (1800-1810)' })
      .click();
    await picker.getByRole('button', { name: 'Added' }).waitFor();
    await shot(page, 'volumes-picker');
    await picker.getByRole('button', { name: 'Close' }).click();

    // On the list, it downloads one Image each second, until the stop.
    const book = list.getByRole('row').filter({ hasText: 'I Aa:1' });
    await book.getByText('1800–1810').waitFor();
    await book.getByRole('button', { name: 'Download' }).click();
    await book.getByText(/^Downloading \d+%/).waitFor();
    await shot(page, 'volumes-downloading');
    await book.getByRole('button', { name: 'Stop' }).click();
    await book.getByRole('button', { name: 'Download' }).waitFor();
    await book.getByText(/^\d+%$/).waitFor();

    // After the open in the Scan viewer, it is marked as the shown Volume.
    await book.getByRole('cell', { name: 'I Aa:1' }).click();
    await openList(page, 'Volumes');
    await list
      .locator('tr[aria-current="true"]', { hasText: 'I Aa:1' })
      .waitFor();
    await shot(page, 'volumes-shown');

    // Nothing else is on this computer. So all the books belong to the tree,
    // and there is no separate choice. Its page numbers are marked as checked,
    // for every tree. With no offload folder, its trash button removes it from
    // the disk, after a question.
    expect(await list.getByRole('button', { name: 'This tree' }).count()).toBe(
      0
    );
    // First marked as none, then as checked.
    const pages = book.getByRole('cell').nth(4);
    await pages.click({ button: 'right' });
    await shot(page, 'volumes-pages-menu');
    await page
      .getByRole('menuitem', { name: 'Mark as no page numbers' })
      .click();
    await book.getByText('None', { exact: true }).waitFor();
    await shot(page, 'volumes-no-pages');
    await pages.click({ button: 'right' });
    await page
      .getByRole('menuitem', { name: 'Unmark no page numbers' })
      .click();
    // Wait for the end, because the menu of a row waits while an action runs.
    await book
      .getByText('None', { exact: true })
      .waitFor({ state: 'detached' });
    await pages.click({ button: 'right' });
    await page
      .getByRole('menuitem', { name: 'Mark page numbers checked' })
      .click();
    await book.getByText('Checked').waitFor();
    await shot(page, 'volumes-checked');
    await book.getByRole('button', { name: 'Remove', exact: true }).click();
    const ask = page.getByRole('alertdialog', { name: 'Remove I Aa:1?' });
    await ask.getByRole('button', { name: 'Remove' }).click();

    // With no Citations, the same button then removes it from the list.
    await book.getByRole('button', { name: 'Remove from the list' }).click();
    await list.getByText('No sources here cite a Volume yet.').waitFor();
  });
});

test("the picker offers the Volumes the Selected person's Facts fit", async () => {
  await withApp(async ({ page }) => {
    await importTree(page, 'myheritage-export.ged');
    await openList(page, 'Volumes');
    await page.getByRole('button', { name: 'Add volumes…' }).click();

    // Matti was born in Juva in 1780, so he is in its rippikirja of his
    // childhood.
    const fits = page
      .getByRole('dialog', { name: 'Add volumes' })
      .getByRole('region', { name: 'Fits Matti Esimerkki' });
    await fits
      .getByRole('button', {
        name: 'Open I Aa:1 Pää- ja rippikirjat (1790-1796)'
      })
      .waitFor();
    await shot(page, 'volumes-fits');

    // After the pick of a parish, its Volumes scroll up past his fits.
    await page
      .getByRole('dialog', { name: 'Add volumes' })
      .getByRole('button', { name: 'Juvan seurakunnan arkisto' })
      .click();
    expect(
      await fits.evaluate((el) => {
        const main = el.parentElement?.getBoundingClientRect();
        return (
          main !== undefined &&
          el.getBoundingClientRect().bottom <= main.top + 1
        );
      })
    ).toBe(true);
    await shot(page, 'volumes-parish');
  });
});

test('the This tree / All trees choice is kept as the tab closes and opens', async () => {
  await withApp(async ({ page }) => {
    // A Volume with a partial download for one tree is on this computer, but
    // not on the Book list of another tree.
    await newTree(page);
    await openList(page, 'Volumes');
    const list = page.locator('sl-volumes');
    await list.getByRole('button', { name: 'Add volumes…' }).click();
    const picker = page.getByRole('dialog', { name: 'Add volumes' });
    await picker
      .getByRole('button', { name: '+ Find a parish in Astia' })
      .click();
    await picker.getByLabel('Parish in Astia').fill('Keksitty');
    await picker
      .getByRole('button', { name: 'Keksityn seurakunnan arkisto' })
      .click();
    await picker
      .getByRole('button', { name: 'Add I Aa:1 Rippikirja (1800-1810)' })
      .click();
    await picker.getByRole('button', { name: 'Added' }).waitFor();
    await picker.getByRole('button', { name: 'Close' }).click();
    const book = list.getByRole('row').filter({ hasText: 'I Aa:1' });
    await book.getByRole('button', { name: 'Download' }).click();
    await book.getByText(/^Downloading \d+%/).waitFor();
    await book.getByRole('button', { name: 'Stop' }).click();
    await book.getByRole('button', { name: 'Download' }).waitFor();

    await page.goto(new URL('/', page.url()).toString());
    await importTree(page, 'myheritage-export.ged', 'Toinen suku');
    await openList(page, 'Volumes');
    await list.getByRole('button', { name: 'All trees' }).click();
    const allPressed = list.locator(
      'button[aria-pressed="true"]:has-text("All trees")'
    );
    await allPressed.waitFor();

    // The state stays after the Photos tab and after a close of the lists.
    await openList(page, 'Photos');
    await openList(page, 'Volumes');
    await allPressed.waitFor();
    await page.getByRole('button', { name: /^Volumes, Photos/ }).click();
    await openList(page, 'Volumes');
    await allPressed.waitFor();
  });
});

test("All trees shows every tree's books, cited by every tree", async () => {
  await withApp(async ({ page }) => {
    // One tree cites the Volumes of Juva. Another tree, made after it, cites
    // none.
    await importTree(page, 'myheritage-export.ged', 'Toinen suku');
    await page.goto(new URL('/', page.url()).toString());
    await newTree(page);
    await openList(page, 'Volumes');
    const list = page.locator('sl-volumes');
    await list.getByText('No sources here cite a Volume yet.').waitFor();

    // Under All trees, the Volumes of the other tree, with its Citations.
    await list.getByRole('button', { name: 'All trees' }).click();
    const rows = list.locator('tr.book');
    await rows.first().waitFor();
    const cited = await list.locator('tr.book td:nth-child(4)').allInnerTexts();
    expect(cited.some((c) => Number(c) > 0)).toBe(true);
    // None of them is on the list of this tree, so none can be removed from it.
    expect(
      await list.getByRole('button', { name: 'Remove from the list' }).count()
    ).toBe(0);
    await shot(page, 'volumes-all-trees');
  });
});

test('a wheel turn on Change volume does not zoom the scan', async () => {
  await withApp(async ({ page }) => {
    await newTree(page);
    await openJuvaVolume(page, 'Syntyneiden ja kastettujen luettelot');
    const scan = page.getByRole('img', { name: 'Image 1' });
    await scan.waitFor();
    const before = await scan.boundingBox();

    await rightClickLine(page, 1, 1);
    await page.getByRole('menuitem', { name: 'Change Volume…' }).click();
    const picker = page.getByRole('dialog', { name: 'Change volume' });
    await picker
      .getByRole('button', { name: 'Juvan seurakunnan arkisto' })
      .waitFor();
    const at = await picker.boundingBox();
    if (at === null) throw new Error('the picker is not shown');
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
    await page.mouse.wheel(0, -1600);
    await nextFrames(page);
    await picker.getByRole('button', { name: 'Close' }).click();

    expect(await scan.boundingBox()).toEqual(before);
  });
});
