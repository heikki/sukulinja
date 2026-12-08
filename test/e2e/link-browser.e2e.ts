// The browser of links in Settings. The app keeps the choice.

import { afterAll, expect, test } from 'bun:test';

import { closeBrowser, shot, withApp } from './app';
import { newTree } from './steps';

afterAll(closeBrowser);

test('Settings chooses Safari for links, and the app keeps it', async () => {
  await withApp(async ({ page }) => {
    await newTree(page);
    const gear = page.getByRole('button', { name: 'Settings' });
    const links = page.getByRole('group', { name: 'Open links in' });
    const safari = links.getByRole('button', { name: 'Safari' });

    await gear.click();
    await links
      .getByRole('button', { name: 'Default browser' })
      .and(page.locator('[aria-pressed="true"]'))
      .waitFor();
    await safari.click();
    await safari.and(page.locator('[aria-pressed="true"]')).waitFor();
    await shot(page, 'settings-links-safari');

    // After a reload, the app gives the choice again.
    await page.reload();
    await gear.click();
    await safari.and(page.locator('[aria-pressed="true"]')).waitFor();
    expect(await safari.getAttribute('aria-pressed')).toBe('true');
  });
});
