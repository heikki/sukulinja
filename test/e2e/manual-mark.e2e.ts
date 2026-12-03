// A MyHeritage reference placed by hand (ADR-0021, ADR-0033). Its Estimate is
// at the location of the reference. A person can look at another Volume of the
// Book first. Place entry marks the line and makes it a Citation of the Image.

import { afterAll, expect, test } from 'bun:test';
import { rename } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { closeBrowser, shot, withApp } from './app';
import { importTree, openJuvaVolume, openList, rightClickLine } from './steps';

afterAll(closeBrowser);

test("a reference's entry is placed by hand", async () => {
  await withApp(
    async ({ page, dataDir }) => {
      await importTree(page, 'myheritage-export.ged');
      await openJuvaVolume(page, 'Pää- ja rippikirjat (1790-1796)');
      await page.getByLabel('Image', { exact: true }).fill('12');
      await page.keyboard.press('Enter');
      const people = page.locator('sl-scan-people');
      await people.getByText('Estimates', { exact: true }).waitFor();
      const cited = people.getByRole('navigation', { name: 'Cited images' });
      expect(
        await cited
          .getByRole('button', { name: '12' })
          .getAttribute('aria-current')
      ).toBe('true');
      await shot(page, 'manual-mark-cited');
      await people.getByRole('button', { name: /Matti Esimerkki/ }).click();

      // The Volumes of the Book, with the Volume that the reference fits first.
      await rightClickLine(page, 12, 3);
      await page.getByRole('menuitem', { name: 'Change Volume…' }).click();
      await page.getByRole('region', { name: 'Fits the reference' }).waitFor();
      await shot(page, 'manual-mark-volumes');
      await page
        .getByRole('button', { name: /^Open .*I Aa:2/ })
        .first()
        .click();
      await page.getByText('· Pää- ja rippikirjat (1797-1803)').waitFor();
      await page.getByText('No one in the tree is linked here.').waitFor();

      // Back in its own Volume, on its page, with the entry placed on a line.
      await rightClickLine(page, 1, 1);
      await page.getByRole('menuitem', { name: 'Change Volume…' }).click();
      await page
        .getByRole('button', { name: /^Open .*I Aa:1/ })
        .first()
        .click();
      await page.getByText('· Pää- ja rippikirjat (1790-1796)').waitFor();
      expect(await page.getByLabel('Image', { exact: true }).inputValue()).toBe(
        '12'
      );
      await rightClickLine(page, 12, 3);
      const placing = page.getByRole('menuitem', { name: /^Place entry/ });
      await placing.waitFor();
      await shot(page, 'manual-mark-menu');
      await placing.click();
      // The placement uses the card of an Entry next to the scan, as Edit does.
      const card = page.locator('sl-scan-entry');
      await card.getByText('Place entry').waitFor();
      await card.getByLabel('Kind of entry').waitFor();
      await shot(page, 'manual-mark-placing');
      await page.getByRole('button', { name: 'Save', exact: true }).click();
      // The save ends when the card of the placement goes.
      await card.getByText('Place entry').waitFor({ state: 'detached' });
      // It is now an Entry, first in the list, under no heading.
      await people
        .getByText('Estimates', { exact: true })
        .waitFor({ state: 'detached' });
      await shot(page, 'manual-mark-marked');

      // The reference is now a Citation of the Image (ADR-0016). Its Entry can
      // be edited or deleted. Another Volume is still available from a
      // right-click.
      await page.locator('[data-own]').click({ button: 'right' });
      expect(await page.getByRole('menuitem').allInnerTexts()).toEqual([
        'Edit',
        'Delete',
        'Add reminder…'
      ]);
      await page.keyboard.press('Escape');
      await rightClickLine(page, 12, 1);
      expect(await page.getByRole('menuitem').allInnerTexts()).toEqual([
        'New entry',
        'Add reminder…',
        'Change Volume…'
      ]);
      await page.keyboard.press('Escape');

      // After the offload, the Volume keeps only its cited Image on disk. The
      // other Images are in the offload folder from Settings.
      await page.getByRole('button', { name: 'Settings' }).click();
      await page.getByRole('button', { name: 'Choose…' }).click();
      await page.getByTitle(/sukulinja-e2e-.*offload$/m).waitFor();
      await shot(page, 'manual-mark-offload-folder');
      await page.keyboard.press('Escape');
      await openList(page, 'Volumes');
      const list = page.locator('sl-volumes-list');
      // The test looked at another Volume. So every book on this computer shows
      // next to the books of the tree.
      await list.getByRole('button', { name: 'All trees' }).click();
      await list.getByRole('row').filter({ hasText: 'I Aa:2' }).waitFor();
      const row = list.getByRole('row').filter({ hasText: 'I Aa:1' });
      // A Volume with a partial download can only be removed. A complete Volume
      // has an offload in place of the download. The offload does not ask, and
      // its title first gives the freed space.
      await row.getByRole('button', { name: 'Remove', exact: true }).waitFor();
      await shot(page, 'manual-mark-partly-downloaded');
      await row.getByRole('button', { name: 'Download' }).click();
      const offload = row.getByRole('button', { name: 'Offload' });
      await offload.waitFor();
      const downloaded = row.locator('td').nth(5);
      const had = await downloaded.getAttribute('title');
      // It took the place of the Download button, already under the pointer.
      await page.mouse.move(0, 0);
      await offload.hover();
      await row.locator('button[title^="Offload: frees "]').waitFor();
      await offload.click();
      await row.locator('td[title^="Offloaded: "]').waitFor();
      expect(
        await row
          .getByRole('button', { name: 'Download' })
          .getAttribute('title')
      ).toMatch(/^Download: brought back from the offload folder/);
      await shot(page, 'manual-mark-offloaded');

      // With the drive of the folder disconnected, an Image there shows a note.
      // It shows again after the drive comes back.
      const folder = join(dirname(dataDir), 'offload');
      await rename(folder, `${folder}-away`);
      await page.getByLabel('Image', { exact: true }).fill('13');
      await page.keyboard.press('Enter');
      await page.getByText('Offload folder not connected').waitFor();
      await page.keyboard.press('Escape');
      await shot(page, 'manual-mark-folder-away');
      await rename(`${folder}-away`, folder);
      await page.getByRole('button', { name: 'Retry' }).click();
      await page.getByText('Offload folder not connected').waitFor({
        state: 'detached'
      });
      expect(await page.getByText('Offloaded', { exact: true }).count()).toBe(
        0
      );

      await openList(page, 'Volumes');
      await row.getByRole('button', { name: 'Download' }).click();
      await row.getByRole('button', { name: 'Offload' }).waitFor();
      // After the return from the offload folder, all its Images are on disk
      // again. Only the others come from Astia.
      expect(await downloaded.getAttribute('title')).toBe(had);
      await shot(page, 'manual-mark-brought-back');

      // After the offload, the trash button of the other Volume also removes it
      // from the folder, after a question. Then it is not on this computer.
      const other = list.getByRole('row').filter({ hasText: 'I Aa:2' });
      await other.getByRole('button', { name: 'Download' }).click();
      await other.getByRole('button', { name: 'Offload' }).click();
      await other.getByRole('button', { name: 'Remove', exact: true }).click();
      await shot(page, 'manual-mark-remove');
      await page
        .getByRole('alertdialog', { name: 'Remove I Aa:2?' })
        .getByRole('button', { name: 'Remove' })
        .click();
      await other.waitFor({ state: 'detached' });
    },
    // A complete download without the pause between Images.
    { downloads: { gapMs: 0 } }
  );
});
