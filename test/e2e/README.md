# E2E tests

`bun test` runs the e2e tests. The Chromium of Playwright drives the app from `bun dev`, against a fixture Astia. ADR-0034 gives the reasons for this design.

## Running

```bash
bunx playwright install chromium   # one-time
bun run e2e                        # every test, headless
bun run e2e:headed                 # every test in a window you can watch
```

One file:

```bash
bun test --timeout 30000 ./test/e2e/photos.e2e.ts
SUKULINJA_E2E_HEADED=1 bun test --timeout 60000 ./test/e2e/photos.e2e.ts
```

`bun run e2e <file>` still runs all tests, because the script already names every test.

CI runs the files in three parts. `timings.json` keeps the time of each file, so the parts take about the same time. After you add or change slow tests, write the times again:

```bash
bun test --parallel --timeout 30000 --timings=test/e2e/timings.json --update-timings ./test/e2e/*.e2e.ts
```

Screenshots: `SUKULINJA_E2E_SHOTS=<dir> bun run e2e` saves the screenshots that tests take with `shot(page, name)`. In a cloud session, use a folder under `/mnt/project-files/`, never the repo.

A cloud session has no display. For a headed run there, use `xvfb-run -a bun run e2e:headed`.

## Writing a test

- A test is `test/e2e/<path>.e2e.ts`. It is one path of a person through the app. `withApp(async ({ page }) => …)` gives it its own app on an empty data folder. `afterAll(closeBrowser)` closes the shared browser.
- Take steps from `steps.ts` (`newTree`, `importTree`, `openList`, `openJuvaVolume`, `addRelative`, `rightClickLine`, …). When two tests use the same step, put it there.
- Find elements as a person does: by role, label and text. When a test cannot name an element that way, give the element an accessible name in the app. Do not use a test id.
- The data is invented, as in `fixtures/`, because the repo is public.
- Astia is `astia.ts`. It has the archive of Juva (Volumes 1000001–3, with `fixtures/church-book-page.jpg` as every Image) and an invented parish for a search. SSHY has a book of that parish that Astia has not digitized. Claude answers from the script of the test (`withApp(fn, { assistant: […] })`). Vision Match answers from `vision.ts` (`{ vision: findsOn(image, pagesOf) }`). Without them, the models refuse.
- Before each step, Playwright waits until the app has no write that is not done (`aria-busy` on `sl-app`, from `withApp`). So a step after a save needs no wait of its own.
- Wait for the result of a step before you act on it. A Mac can be faster than a cloud session. So a right-click immediately after the open of a photo can go to the photo that showed before.
- Playwright waits 5 s for a step. Nothing here is slow, so a longer wait is a failure.
