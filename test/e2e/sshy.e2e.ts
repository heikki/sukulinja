// A church book that Astia did not digitize, with its Images from SSHY
// (ADR-0051).
//
// - The person turns on SSHY in Settings and signs in. The login stays while
//   SSHY is off. A wrong password is refused.
// - The Volume picker then opens the Volume. The Scan viewer names SSHY, and
//   shows the page numbers from its index.
// - An Entry there is a source that names SSHY.
// - After Astia digitizes the Volume, the Scan viewer and the Volumes list tell
//   it.
// - A book that Astia does not list is a Volume too. Its source names SSHY.
// - When SSHY is down, the viewer tells why an Image does not come.

import { afterAll, expect, test } from 'bun:test';

import type { Page } from 'playwright';

import { closeBrowser, shot, withApp } from './app';
import { newTree, openList, openSection, rightClickLine } from './steps';

afterAll(closeBrowser);

const SSHY_PAGE =
  'https://www.sukuhistoria.fi/sshy/sivut/jasenille/paikat.php?bid=100&pnum=1';

async function signIn(page: Page, password: string) {
  await page.getByLabel('SSHY username').fill('member');
  await page.getByLabel('SSHY password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

test('a book of SSHY is opened, cited and marked', async () => {
  await withApp(async ({ page, astia, sshy }) => {
    await newTree(page);
    await page.getByRole('button', { name: 'Settings' }).click();
    const sshySwitch = page.getByRole('group', { name: 'SSHY' });
    await shot(page, 'sshy-settings-off');
    await sshySwitch.getByRole('button', { name: 'On' }).click();
    await page.getByLabel('SSHY username').waitFor();
    await shot(page, 'sshy-settings-on');
    await signIn(page, 'wrong');
    await page
      .getByText("SSHY didn't accept the username and password.")
      .waitFor();
    await signIn(page, 'secret');
    await page.getByText('Signed in as member').waitFor();
    await shot(page, 'sshy-settings-signed-in');
    await sshySwitch.getByRole('button', { name: 'Off' }).click();
    await page.getByText('Signed in as member').waitFor({ state: 'detached' });
    await sshySwitch.getByRole('button', { name: 'On' }).click();
    await page.getByText('Signed in as member').waitFor();
    await page.keyboard.press('Escape');

    await openList(page, 'Volumes');
    await page.getByRole('button', { name: 'Add volumes…' }).click();
    const picker = page.getByRole('dialog', { name: 'Add volumes' });
    await picker
      .getByRole('button', { name: '+ Find a parish in Astia' })
      .click();
    await picker.getByLabel('Parish in Astia').fill('Keksitty');
    await picker
      .getByRole('button', { name: 'Keksityn seurakunnan arkisto' })
      .click();
    await picker.getByText('SSHY').first().waitFor();
    await shot(page, 'sshy-picker');
    await picker.getByRole('button', { name: /^Add I Ab:7/ }).click();
    await picker.getByRole('button', { name: /^Open .*I Ab:7/ }).click();
    await page.keyboard.press('Escape');

    const viewer = page.getByRole('region', { name: 'Scan viewer' });
    const link = viewer.getByRole('link', { name: 'SSHY' });
    expect(await link.getAttribute('href')).toBe(SSHY_PAGE);
    await page.getByRole('img', { name: 'Image 1' }).waitFor();
    // The app gets no Image that the person did not open.
    expect(sshy.asked.filter((a) => a.startsWith('image '))).toEqual([
      'image 100 1'
    ]);

    await rightClickLine(page, 1, 1);
    await page.getByRole('menuitem', { name: 'New entry' }).click();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await openSection(page, 'Sources');
    await page.getByText('Lastenkirjat (1890-1899) · SSHY').first().waitFor();
    await shot(page, 'sshy-viewer');
    await openList(page, 'Volumes');
    const row = page.locator('sl-volumes').getByRole('row');
    await row.filter({ hasText: 'I Ab:7' }).getByText('SSHY').waitFor();
    await shot(page, 'sshy-volumes');

    // Astia digitizes it. The next open of the Volume tells it.
    astia.rescan('2000002', 9);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await openList(page, 'Volumes');
    await row.filter({ hasText: 'I Ab:7' }).click();
    await viewer.getByText('· now in Astia').waitFor();
    await page.keyboard.press('Escape');
    await openList(page, 'Volumes');
    await row.filter({ hasText: 'now in Astia' }).waitFor();
    await shot(page, 'sshy-astia-has');

    // Another Image does not come while SSHY is down.
    await page.keyboard.press('Escape');
    sshy.down = true;
    await page.getByRole('button', { name: 'Next image' }).click();
    await viewer
      .getByText("SSHY couldn't be reached or gave no answer.")
      .waitFor();
    await shot(page, 'sshy-failed');
  });
});

test('a book that Astia does not list is opened and cited', async () => {
  await withApp(async ({ page }) => {
    await newTree(page);
    await page.getByRole('button', { name: 'Settings' }).click();
    await page
      .getByRole('group', { name: 'SSHY' })
      .getByRole('button', { name: 'On' })
      .click();
    await signIn(page, 'secret');
    await page.getByText('Signed in as member').waitFor();
    await page.keyboard.press('Escape');
    await openList(page, 'Volumes');
    await page.getByRole('button', { name: 'Add volumes…' }).click();
    const picker = page.getByRole('dialog', { name: 'Add volumes' });
    await picker
      .getByRole('button', { name: '+ Find a parish in Astia' })
      .click();
    await picker.getByLabel('Parish in Astia').fill('Keksitty');
    await picker
      .getByRole('button', { name: 'Keksityn seurakunnan arkisto' })
      .click();
    await picker.getByRole('button', { name: /^Add I Aa:38/ }).click();
    await shot(page, 'sshy-own-picker');
    await picker.getByRole('button', { name: /^Open .*I Aa:38/ }).click();
    await page.keyboard.press('Escape');
    await page.getByRole('img', { name: 'Image 1' }).waitFor();
    await rightClickLine(page, 1, 1);
    await page.getByRole('menuitem', { name: 'New entry' }).click();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await openSection(page, 'Sources');
    await page.getByText('Rippikirja (1910-1919) · SSHY').first().waitFor();
    await shot(page, 'sshy-own-viewer');
    await openList(page, 'Volumes');
    await page
      .locator('sl-volumes')
      .getByRole('row')
      .filter({ hasText: 'I Aa:38' })
      .getByText('SSHY')
      .waitFor();
    await shot(page, 'sshy-own-volumes');
  });
});
