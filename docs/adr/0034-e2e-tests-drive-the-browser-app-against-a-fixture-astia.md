Status: accepted (2026-11-17)

# E2E tests drive the browser app against a fixture Astia

Until now, the tests are `bun test` unit and integration tests. They cover the operations of the server on a real SQLite database, the client state, GEDCOM fixtures and tree snapshots. A person checked the UI by hand, with `bun dev` and screenshots. Heikki (2026-11-17) wants end-to-end tests. They must run in the cloud sessions of Claude and on his Mac. The first test builds a tree from nothing. The cloud cannot reach Astia, and the tests must not depend on it in any case.

- **The Chromium of Playwright drives the page that `bun dev` serves**, from `bun test`. There is one test runner and no second config. The tests are `test/e2e/*.e2e.ts`, outside the patterns of `bun test`, and `bun run e2e` runs them. Playwright has a pin to the version that the cloud image ships with its browser. So a cloud session downloads nothing.
- **One server for both.** `serveInBrowser` (`src/server/browser.ts`) is the page and the API as a browser tab gets them. `bun dev` calls it with the data folder of the checkout. A test calls it with a fixture setup. A test serves it in its own process, next to the browser that it drives.
- **Each test starts empty.** It gets its own data folder in the temp directory, and the folder is removed after. There is no demo seed and no real data. Names, places and the church book page are invented.
- **Nothing goes outside the machine.** The seams of `createApi` take the fakes.
  - Astia is the Juva archive of the unit tests (`juvaAstia`), under numeric Volume ids, as the routes want. Each Image is a picture of an invented church book page (`test/e2e/fixtures/`).
  - Exports go to the data folder.
  - Claude answers the assistant from the script of the test (`scripted`, as in the unit tests).
  - The reader of Vision Match finds people where the test says (`findsOn`).
  - A test that gives neither gets models that refuse. So a key in the environment never reaches Claude.
- **Tests find elements as a person does**: by role, label and text. Playwright reads them through the shadow roots of the Lit components. When a test cannot name an element in this way, the element gets an accessible name in the app, not a test id.
- **Screenshots come from the same run.** `SUKULINJA_E2E_SHOTS=<dir>` saves the shots that a test takes. So a cloud thread shows a UI change from a test, not by hand.
- **Not in `verify` yet.** CI runs `bun run e2e` after the unit tests. The pre-push hook stays at about 30 s. The e2e tests can join `verify` when the suite shows that it stays fast.

## Considered options

- **`@playwright/test` as a separate runner.** Rejected: it is a second runner and config for a few flows. It also runs under Node, not Bun, and the HTML bundling of `bun dev` needs Bun.
- **Recorded Astia answers (HTTP fixtures).** Rejected: the `Astia` interface is already the seam that the unit tests use. Recordings of real archives would bring the pages of real people into a public repo.
- **Drive the Electrobun app.** Rejected for now: it runs only on macOS, and the browser page is the same UI. A person still checks native menus, file dialogs and the window by hand.

## Consequences

- `dev.ts` now only chooses its data folder. `ApiOptions` is exported.
- `memoryAstia` takes the bytes that its Images hold, and `juvaAstia` passes options through. The scripted answers of the assistant move to `assistant/testing.ts`.
- The segmented choices of Settings are groups with the names of their rows. So a test (and a screen reader) can tell the On of the Assistant from the On of Page numbers.
- CI installs Chromium before the e2e step. A cloud image with another Playwright version needs a new pin to match.
