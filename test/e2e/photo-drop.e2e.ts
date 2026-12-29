// Pictures dragged into the app from the Finder. A drop on the Photos list adds
// them. A drop on the Photo viewer replaces the shown Photo with a new version.
// The app refuses a drop at any other place.

import { afterAll, expect, test } from 'bun:test';
import { resolve } from 'node:path';

import { closeBrowser, shot, withApp } from './app';
import {
  dragFiles,
  newTree,
  nextFrames,
  openList,
  PHOTOS,
  rightClickPhoto
} from './steps';

afterAll(closeBrowser);

// A picture that is not a Photo of the dataset.
const OTHER = resolve(
  import.meta.dir,
  '../../resources/icon.iconset/icon_512x512.png'
);

test('dropped pictures become photos, or a new version of the shown one', async () => {
  await withApp(async ({ page }) => {
    await newTree(page);
    await openList(page, 'Photos');
    const list = page.locator('sl-photos');
    const empty = list.getByText('There are no photos here.');
    await empty.waitFor();

    // The hint shows during the drag, and goes when the drag stops.
    await dragFiles(empty, PHOTOS, { drop: false });
    await list.getByText('Drop to add photos').waitFor();
    await shot(page, 'drop-list');
    await list.getByText('Drop to add photos').waitFor({ state: 'detached' });

    // The drop asks for the Origin, as Add photos does.
    await dragFiles(empty, PHOTOS);
    const form = page.getByRole('dialog', { name: 'Origin of 2 new photos' });
    await form.getByRole('button', { name: 'Add', exact: true }).click();
    const viewer = page.getByRole('region', { name: 'Photo viewer' });
    await viewer.getByText('Photo 1 of 2').waitFor();
    const photo = viewer.locator('img[alt="Photo"]:not(.hidden)');
    await photo.waitFor();

    // A press on the viewer closes the lists.
    await viewer.getByText('Photo 1 of 2').click();

    // Another picture on the Photo viewer waits for the person.
    await dragFiles(photo, [OTHER], { drop: false });
    await viewer.getByText('Drop to replace with a new version').waitFor();
    await shot(page, 'drop-viewer');
    await dragFiles(photo, [OTHER]);
    await viewer.getByText(/seems to be another picture/).waitFor();
    await viewer.getByRole('button', { name: 'Cancel', exact: true }).click();

    // Two pictures cannot replace one. The drop closes the search for a person.
    await rightClickPhoto(page, 0.3, 0.3);
    await page.getByRole('menuitem', { name: 'Tag someone here…' }).click();
    await dragFiles(photo, PHOTOS);
    await page
      .getByRole('menuitem', { name: 'Matti Esimerkki' })
      .waitFor({ state: 'detached' });
    await viewer.getByText(/2 files, but it needs one/).waitFor();
    await shot(page, 'drop-two');
    await viewer.getByRole('button', { name: 'OK' }).click();

    // The app refuses a drop on the tree, so the browser does not open the
    // file. The drop adds nothing.
    await page.keyboard.press('Escape');
    expect(await dragFiles(page.locator('sl-chart'), [OTHER])).toBe(true);
    await openList(page, 'Photos');
    await list.locator('button.photo').first().waitFor();
    expect(await list.locator('button.photo').count()).toBe(2);

    // A drag that starts in the app adds nothing, also when it has a file.
    const thumb = list.locator('button.photo').first();
    await thumb.dispatchEvent('dragstart');
    await dragFiles(thumb, [OTHER]);
    await thumb.dispatchEvent('dragend');
    await nextFrames(page);
    expect(
      await page.getByRole('dialog', { name: /^Origin of / }).count()
    ).toBe(0);
  });
});
