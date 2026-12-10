// A family from the menu on the boxes in the tree. The test adds relatives,
// moves one to other parents and deletes one.

import { afterAll, expect, test } from 'bun:test';

import { closeBrowser, shot, withApp } from './app';
import { addRelative, boxOf, fromBox, newTree, openSection } from './steps';

afterAll(closeBrowser);

test('relatives are added, moved and deleted from their boxes', async () => {
  await withApp(async ({ page }) => {
    await newTree(page);
    await addRelative(page, 'Matti', 'Add father…', ['Juho', 'Esimerkki']);
    await addRelative(page, 'Matti', 'Add mother…', ['Maria', 'Malli']);
    await addRelative(page, 'Matti', 'Add spouse…', ['Liisa', 'Keksitty']);
    // A daughter. A new child starts as a son, with the surname of the father.
    await fromBox(page, 'Matti', 'Add child…');
    await page.getByLabel('Given names').fill('Anna');
    expect(await page.getByLabel('Surname').inputValue()).toBe('Esimerkki');
    await page.getByLabel('Sex').selectOption('Female');
    // A wrong date stops the add.
    await page.getByLabel('Born').fill('kesällä');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    const wrong = page.getByText('Write the date like this');
    await wrong.waitFor();
    await shot(page, 'add-child-wrong-date');
    await page.getByLabel('Born').fill('3.3.1890');
    await wrong.waitFor({ state: 'detached' });
    await page.getByLabel('Deceased').check();
    await shot(page, 'add-child-form');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await boxOf(page, 'Anna').waitFor();
    // The panel shows her birth, and a death with no date.
    await boxOf(page, 'Anna').click();
    await openSection(page, 'Facts');
    const facts = page.locator('sl-person-panel');
    await facts.getByRole('button', { name: 'Birth 3.3.1890' }).waitFor();
    await facts.getByRole('button', { name: /^Death/ }).waitFor();
    await shot(page, 'add-child-added');
    // Her edit form has the fields of the add form. It starts with her dates,
    // and a change of a date changes her Fact.
    await page.getByTitle('Edit the name and dates').click();
    expect(await page.getByLabel('Born').inputValue()).toBe('3.3.1890');
    expect(await page.getByLabel('Deceased').isDisabled()).toBe(true);
    await shot(page, 'edit-form');
    await page.getByLabel('Born').fill('4.3.1890');
    await page.getByLabel('Death date').fill('1950');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await facts.getByRole('button', { name: 'Birth 4.3.1890' }).waitFor();
    await facts.getByRole('button', { name: 'Death 1950' }).waitFor();
    expect(await facts.getByRole('button', { name: /^Birth/ }).count()).toBe(1);
    await shot(page, 'edit-saved');
    await addRelative(page, 'Matti', 'Add sibling…', ['Pekka', 'Esimerkki']);
    expect(await page.locator('[data-box-key]').count()).toBe(6);

    // Pekka was the son of Matti, not his brother.
    await fromBox(page, 'Pekka', 'Move to other parents…');
    const move = page.getByRole('dialog');
    await move.getByRole('combobox').fill('Matti');
    await page.getByRole('option', { name: 'Matti Esimerkki' }).click();
    await move.getByRole('button', { name: 'Move', exact: true }).click();
    await openSection(page, 'Family');
    const family = page.locator('sl-person-panel');
    await family
      .getByRole('button', { name: 'Father Matti Esimerkki' })
      .waitFor();
    await family
      .getByRole('button', { name: 'Sister Anna Esimerkki' })
      .waitFor();
    await shot(page, 'family-moved');

    await fromBox(page, 'Anna', 'Delete person');
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await boxOf(page, 'Anna').waitFor({ state: 'detached' });
    expect(await page.locator('[data-box-key]').count()).toBe(5);
    await family
      .getByRole('button', { name: 'Sister Anna Esimerkki' })
      .waitFor({ state: 'detached' });
  });
});

test('a spouse of a parent with no partner becomes a parent of the children too', async () => {
  await withApp(async ({ page }) => {
    await newTree(page);
    await addRelative(page, 'Matti', 'Add father…', ['Juho', 'Esimerkki']);
    // The form offers the children of Juho, and the add puts Maria with him.
    await fromBox(page, 'Juho', 'Add spouse…');
    await page.getByLabel('Given names').fill('Maria');
    await page.getByLabel('Surname').fill('Malli');
    const children = page.getByLabel('Parent of');
    expect(await children.locator('option:checked').textContent()).toContain(
      'Matti Esimerkki'
    );
    await shot(page, 'spouse-children-form');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await boxOf(page, 'Maria').waitFor();
    await boxOf(page, 'Matti').click();
    await openSection(page, 'Family');
    const family = page.locator('sl-person-panel');
    await family.getByRole('button', { name: 'Mother Maria Malli' }).waitFor();
    await shot(page, 'spouse-children-added');
  });
});
