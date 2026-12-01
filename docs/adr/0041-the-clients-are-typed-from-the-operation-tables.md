# The clients are typed from the operation tables

Amends ADR-0027.

ADR-0027 defined each operation once, in a table. It kept `DatasetApi` as it was, so that no screen or state had to change, and a new operation still took five places: the table, a handler, a `DatasetApi` method, the line that sent it, and the memory fake. The memory fake also kept copies of the server's rules. They were the Book list, page locks, Reminder numbering and Tags. eb75da7 had already removed some of these copies because they did not agree with the server.

Heikki decided (2026-12-01):

- **The client's type comes from the table.** `ClientOf` (`client/dataset-api/ask.ts`) gives one method for each operation, named after it. The method takes the operation's input object and an abort signal, for example `api.person({ personId }, signal)`. An operation that takes nothing takes only the signal. `DatasetApi` is that type for `OPERATIONS`, together with a small part written by hand for what isn't an operation. That part holds the Image, thumbnail and Photo addresses, adding a Photo as a form, and a Volume's re-scan. `AppApi` is the same type for `APP_OPERATIONS`.
- **The words for a refusal live in the table.** Each operation names what it does (`doing`), such as 'Saving' or 'Deleting the photo'. A refusal that has no words of its own says that this failed.
- **The memory fake keeps no copy of the app's rules.** `memoryDatasetApi` answers the reads from the dataset a test gives. A Volume's pages are still counted from its pins, but by the app's own page numbering module rather than a copy of it. Any other call answers with what the test gives for its name, or with undefined. It records each call by its name and input. A test of the app's rules asks the served dataset (`served.ts`).
- **Every operation is asked of the server.** `contract.test.ts` records the operations its served dataset was asked, and fails when any operation in the table was not asked. The operations that other files ask are listed by file in `contract-coverage.ts`, and each of those files checks that it asked them. A refusal counts as asked, since the route and the input were still read.

## Consequences

- A new operation is a row in its context's table and a handler. The type checks that the handler exists, and the client has the method at once.
- Every call site passes the operation's input object, so a screen reads the same names as the server.
- `switchFilming` is still wrapped by hand, because switching changes the Image addresses.
- The operations every dataset shares (`APP_OPERATIONS`) are not in the contract test's check. Their server tests ask them directly.
