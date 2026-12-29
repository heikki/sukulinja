// Steps that more than one e2e test uses, as a person does them.

import { basename, resolve } from 'node:path';

import type { Locator, Page } from 'playwright';

// A new dataset, "Esimerkin suku", with Matti Esimerkki as its first person.
// Then the app shows his tree.
export async function newTree(page: Page) {
  await page.getByRole('button', { name: 'New dataset…' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Esimerkin suku');
  await page.getByLabel('Given names').fill('Matti');
  await page.getByLabel('Surname').fill('Esimerkki');
  await page.getByRole('button', { name: 'Create' }).click();
  await page.waitForURL(/\/d\/esimerkin-suku\/#\/person\/1$/);
}

// Imports the GEDCOM or GEDZIP in test/e2e/fixtures, or at an absolute path,
// from the dataset list as `name`. Then the app shows its tree.
export async function importTree(
  page: Page,
  file: string,
  name = 'Esimerkin suku'
) {
  await page
    .locator('#file-input')
    .setInputFiles(resolve(import.meta.dir, 'fixtures', file));
  await page.getByLabel('Name').fill(name);
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await page.waitForURL(/\/d\/[^/]+\/#\/person\/\d+$/);
}

// Turns on the Assistant, and Vision Match with it, in Settings.
export async function turnAssistantOn(page: Page) {
  await page.getByRole('button', { name: 'Settings' }).click();
  await page
    .getByRole('group', { name: 'Assistant' })
    .getByRole('button', { name: 'On' })
    .click();
  await page.keyboard.press('Escape');
}

// Shows `tab` in the lists of the corner, and opens them first if they are
// closed. The tab is Volumes, Photos, Reminders, Changes, or the Assistant when
// it is on.
export async function openList(page: Page, tab: string) {
  const tabs = page.getByRole('tab', { name: tab });
  if (!(await tabs.isVisible())) {
    await page.getByRole('button', { name: /^Volumes, Photos/ }).click();
  }
  await tabs.click();
}

// Opens the Volume of the archive of Juva in the Scan viewer, from the Volume
// picker.
export async function openJuvaVolume(page: Page, volume: string) {
  await openList(page, 'Volumes');
  await page.getByRole('button', { name: 'Add volumes…' }).click();
  const picker = page.getByRole('dialog', { name: 'Add volumes' });
  await picker
    .getByRole('button', { name: 'Juvan seurakunnan arkisto' })
    .click();
  await picker
    .getByRole('button', {
      name: new RegExp(`^Open .*${RegExp.escape(volume)}`)
    })
    .first()
    .click();
  await page.keyboard.press('Escape');
}

// The dock can show a moment after the page. So the step waits for its rail
// first. Else a dock that shows late stays closed.
export async function openDock(page: Page) {
  await page.locator('sl-side-dock .rail').waitFor({ state: 'attached' });
  const rail = page.locator('sl-side-dock:not([open]) .rail');
  if ((await rail.count()) > 0) await rail.click();
}

// Opens the section of the person panel, and the dock, if they are not open.
export async function openSection(page: Page, name: string) {
  await openDock(page);
  const closed = page
    .locator('sl-person-panel')
    .getByRole('button', { name, expanded: false });
  if ((await closed.count()) > 0) await closed.click();
}

// The box of the person in the tree, by a name on it.
export function boxOf(page: Page, name: string) {
  return page.locator('[data-box-key]').filter({ hasText: name });
}

// Takes `item` from the menu on the box of the person: "Add father…", "Delete
// person" and similar items.
export async function fromBox(page: Page, name: string, item: string) {
  await boxOf(page, name).click({ button: 'right' });
  await page.getByRole('menuitem', { name: item, exact: true }).click();
}

// Adds a new person from the menu on the box of a person: "Add father…" or a
// similar item, then their name.
export async function addRelative(
  page: Page,
  of: string,
  item: string,
  [given, surname]: [string, string]
) {
  await fromBox(page, of, item);
  await page.getByLabel('Given names').fill(given);
  await page.getByLabel('Surname').fill(surname);
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await boxOf(page, given).waitFor();
}

// The locations of the lines of the church book page of the fixture, as
// fractions of the Image: its first four lines, and the column of names.
const PAGE_LINES = [0.171, 0.238, 0.305, 0.372];
const NAME_COLUMN = 0.27;

// A right-click on the line of the shown Image, as a person does it: on the
// picture, or on a Box over it.
export async function rightClickLine(page: Page, image: number, line: number) {
  const at = await page
    .getByRole('img', { name: `Image ${image}` })
    .boundingBox();
  if (at === null) throw new Error(`Image ${image} isn't shown`);
  await page.mouse.click(
    at.x + at.width * NAME_COLUMN,
    at.y + at.height * PAGE_LINES[line - 1]!,
    { button: 'right' }
  );
}

// Adds the pictures from the Photos list, with an Origin if one is given. The
// first Photo then opens in the Photo viewer.
export async function addPhotos(page: Page, files: string[], origin = '') {
  await openList(page, 'Photos');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Add photos…' }).click();
  await (await chooser).setFiles(files);
  const form = page.getByRole('dialog', { name: /^Origin of / });
  await form.getByRole('combobox', { name: 'Origin' }).fill(origin);
  await form.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('region', { name: 'Photo viewer' }).waitFor();
}

// Drags the files from outside the app over `target`, and drops them there
// unless `drop` is false. Playwright has no drag of files, so the events come
// from the page. The result is true when the app handled the last event. Else
// the browser would open the file.
export async function dragFiles(
  target: Locator,
  files: string[],
  { drop = true } = {}
) {
  const data = await Promise.all(
    files.map(async (path) => ({
      name: basename(path),
      type: Bun.file(path).type,
      base64: Buffer.from(await Bun.file(path).bytes()).toString('base64')
    }))
  );
  return await target.evaluate(
    (el, { sent, last }) => {
      const dataTransfer = new DataTransfer();
      for (const { name, type, base64 } of sent) {
        const bytes = Uint8Array.fromBase64(base64);
        dataTransfer.items.add(new File([bytes], name, { type }));
      }
      let handled = false;
      for (const kind of last ? ['dragover', 'drop'] : ['dragover']) {
        handled = !el.dispatchEvent(
          new DragEvent(kind, {
            bubbles: true,
            cancelable: true,
            composed: true,
            dataTransfer
          })
        );
      }
      return handled;
    },
    { sent: data, last: drop }
  );
}

// Two pictures for the Photos of a test.
export const PHOTOS = [
  resolve(import.meta.dir, 'fixtures/church-book-page.jpg'),
  resolve(import.meta.dir, '../../resources/icon.iconset/icon_256x256.png')
];

// A right-click on the shown Photo after its draw, at `x` and `y` as fractions
// of its size.
export async function rightClickPhoto(page: Page, x: number, y: number) {
  const viewer = page.getByRole('region', { name: 'Photo viewer' });
  const photo = viewer.locator('img[alt="Photo"]:not(.hidden)');
  await photo.waitFor();
  const at = await photo.boundingBox();
  if (at === null) throw new Error("the Photo isn't shown");
  await page.mouse.click(at.x + at.width * x, at.y + at.height * y, {
    button: 'right'
  });
}

// A Tag on the shown Photo for a person from the menu.
export async function tag(page: Page, x: number, y: number, who: string) {
  await rightClickPhoto(page, x, y);
  await page.getByRole('menuitem', { name: 'Tag someone here…' }).click();
  await page.getByRole('menuitem', { name: who }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByText(/^Tagging /).waitFor({ state: 'detached' });
}

// Waits for two frames of the page. Then the app has drawn the result of the
// last step. A test uses it before it checks that something did not change.
export async function nextFrames(page: Page) {
  await page.evaluate(async () => {
    const { promise, resolve } = Promise.withResolvers<null>();
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        resolve(null);
      });
    });
    await promise;
  });
}

// Waits for the end of each CSS animation and transition of the page. An
// animation with no end, such as a spinner, does not stop the wait.
export async function settled(page: Page) {
  await page.evaluate(
    async () =>
      await Promise.all(
        document
          .getAnimations()
          .filter((a) => a.effect?.getComputedTiming().endTime !== Infinity)
          .map(async (a) => await a.finished)
      )
  );
}

// Waits until the animations end and the element stays in its place for two
// frames. The wait stops after about 5 s.
export async function steady(page: Page, element: Locator, tries = 100) {
  await settled(page);
  const before = await element.boundingBox();
  await nextFrames(page);
  const after = await element.boundingBox();
  if (Bun.deepEquals(before, after) && before !== null) return;
  if (tries === 0) throw new Error('the element does not stay in its place');
  await steady(page, element, tries - 1);
}
