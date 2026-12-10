// A source in the Sources section of the person panel.
//
// - Its menu has Edit and Delete. The delete of its Citation asks first, as
//   every removal does.
// - Edit of an Entry opens its Entry pane in the Scan viewer. Edit of a source
//   with only a text edits the text in a modal.
// - A click while the Scan viewer shows it changes nothing. The × of the
//   viewer closes it.

import { afterAll, expect, test } from 'bun:test';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { Page } from 'playwright';

import { closeBrowser, shot, withApp } from './app';
import {
  importTree,
  newTree,
  nextFrames,
  openJuvaVolume,
  openSection,
  rightClickLine
} from './steps';

afterAll(closeBrowser);

test("a source's citation is deleted after asking", async () => {
  await withApp(async ({ page }) => {
    await importTree(page, 'myheritage-export.ged');
    await openSection(page, 'Sources');
    const sources = page.locator('sl-person-sources article');
    const before = await sources.count();
    await page
      .locator('sl-person-sources')
      .getByRole('button', { name: 'Show the record' })
      .first()
      .click();
    await shot(page, 'sources-record');

    // A record has no edit. After Cancel, nothing goes.
    await sources.first().click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Delete' }).waitFor();
    await shot(page, 'sources-record-menu');
    if (await page.getByRole('menuitem', { name: 'Edit' }).isVisible()) {
      throw new Error('a record has no edit');
    }
    await page.keyboard.press('Escape');
    await fromSource(page, 0, 'Delete');
    const ask = page.getByRole('alertdialog', { name: 'Delete citation?' });
    await ask.waitFor();
    await shot(page, 'sources-delete-asked');
    await ask.getByRole('button', { name: 'Cancel' }).click();
    await ask.waitFor({ state: 'detached' });
    expect(await sources.count()).toBe(before);

    await fromSource(page, 0, 'Delete');
    await ask.getByRole('button', { name: 'Delete' }).click();
    await ask.waitFor({ state: 'detached' });
    await sources.nth(before - 1).waitFor({ state: 'detached' });
    await shot(page, 'sources-deleted');
  });
});

test('a source clicked again leaves the Scan viewer open, its × closes it', async () => {
  await withApp(async ({ page }) => {
    await importTree(page, 'myheritage-export.ged');
    await openSection(page, 'Sources');
    const title = page.locator('sl-person-sources button.title').first();
    await title.click();
    const viewer = page.getByRole('region', { name: 'Scan viewer' });
    const scan = viewer.getByRole('img', { name: /^Image \d+$/ });
    await scan.waitFor();
    const name = await scan.getAttribute('alt');

    await title.click();
    await nextFrames(page);
    expect(await scan.isVisible()).toBe(true);
    expect(await scan.getAttribute('alt')).toBe(name);
    await shot(page, 'scan-viewer-close');

    await viewer.getByRole('button', { name: 'Close the viewer' }).click();
    await scan.waitFor({ state: 'detached' });
  });
});

// From the menu of the source, as a person opens it with the mouse.
async function fromSource(page: Page, n: number, item: string) {
  await page
    .locator('sl-person-sources article')
    .nth(n)
    .click({ button: 'right' });
  await page.getByRole('menuitem', { name: item, exact: true }).click();
}

test('Edit of an Entry opens its Entry pane in the Scan viewer', async () => {
  await withApp(async ({ page }) => {
    await newTree(page);
    await openJuvaVolume(page, 'Syntyneiden ja kastettujen luettelot');
    await rightClickLine(page, 1, 1);
    await page.getByRole('menuitem', { name: 'New entry' }).click();
    await page.getByLabel('Baptised').fill('5.3.1795');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.locator('[data-own]').waitFor();
    await page
      .getByRole('region', { name: 'Scan viewer' })
      .getByRole('button', { name: 'Close the viewer' })
      .click();

    await openSection(page, 'Sources');
    await page
      .locator('sl-person-sources')
      .getByRole('button', { name: 'Show the record' })
      .first()
      .click();
    await shot(page, 'sources-entry');
    await page.locator('sl-person-sources article').first().click({
      button: 'right'
    });
    await page.getByRole('menuitem', { name: 'Edit', exact: true }).waitFor();
    await shot(page, 'sources-entry-menu');
    await page.getByRole('menuitem', { name: 'Edit', exact: true }).click();
    await page.getByRole('heading', { name: 'Edit entry' }).waitFor();
    expect(await page.getByLabel('Baptised').inputValue()).toBe('5.3.1795');
    await shot(page, 'sources-entry-edit');
  });
});

// A source from another program, with a text and no record.
const TEXTED = [
  '0 HEAD',
  '1 CHAR UTF-8',
  '0 @S1@ SOUR',
  '1 TITL Muistiinpanot',
  '0 @I1@ INDI',
  '1 NAME Matti /Esimerkki/',
  '1 SOUR @S1@',
  '2 DATA',
  '3 TEXT Kirjoitettu muistiin',
  '0 TRLR',
  ''
].join('\n');

test('Edit of a text source edits its text in a modal', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sukulinja-text-'));
  const file = join(dir, 'texted.ged');
  await writeFile(file, TEXTED);
  try {
    await withApp(async ({ page }) => {
      await importTree(page, file);
      await openSection(page, 'Sources');
      await fromSource(page, 0, 'Edit');
      const modal = page.getByRole('dialog', { name: 'Edit text' });
      const text = modal.getByRole('textbox', { name: 'Text' });
      await text.waitFor();
      expect(await text.inputValue()).toBe('Kirjoitettu muistiin');
      await text.fill('Korjattu muistiinpano');
      await shot(page, 'sources-text-edit');
      await modal.getByRole('button', { name: 'Save', exact: true }).click();
      await modal.waitFor({ state: 'detached' });
      await page
        .locator('sl-person-sources')
        .getByRole('button', { name: 'Show the record' })
        .click();
      await page.getByText('Korjattu muistiinpano').waitFor();
    });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
