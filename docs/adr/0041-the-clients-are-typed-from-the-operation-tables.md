# The clients are typed from the operation tables

This amends ADR-0027.

ADR-0027 defined each operation one time, in a table. It kept `DatasetApi` as it was, so that no screen or state had to change. So a new operation still took five places: the table, a handler, a `DatasetApi` method, the line that sent it, and the memory fake. The memory fake also kept copies of the rules of the server: the Book list, page locks, Reminder numbering and Tags. eb75da7 had already removed some of these copies, because they did not agree with the server.

Heikki decided (2026-12-01):

- **The type of the client comes from the table.** `ClientOf` (`client/dataset-api/ask.ts`) gives one method for each operation, with the name of the operation. The method takes the input object of the operation and an abort signal, for example `api.person({ personId }, signal)`. An operation that takes nothing takes only the signal. `DatasetApi` is that type for `OPERATIONS`, with a small part written by hand for what is not an operation. That part holds the Image, thumbnail and Photo addresses, the addition of a Photo as a form, and the re-scan of a Volume. `AppApi` is the same type for `APP_OPERATIONS`.
- **The words for a refusal are in the table.** Each operation names what it does (`doing`), such as 'Saving' or 'Deleting the photo'. A refusal that has no words of its own says that this failed.
- **The memory fake keeps no copy of the rules of the app.** `memoryDatasetApi` answers the reads from the dataset that a test gives. It still counts the pages of a Volume from its pins, but with the page numbering module of the app, not with a copy. Each other call answers with what the test gives for its name, or with undefined. The fake records each call by its name and input. A test of the rules of the app asks the served dataset (`test/served-dataset.ts`).
- **The tests ask the server each operation.** `contract.test.ts` records the operations that its served dataset got. It fails when the table has an operation that no test asked. `contract-coverage.ts` lists by file the operations that other files ask, and each of those files checks that it asked them. A refusal counts as asked, because the server still read the route and the input.

## Consequences

- A new operation is a row in the table of its context, and a handler. The type checks that the handler exists, and the client has the method immediately.
- Each call site passes the input object of the operation. So a screen uses the same names as the server.
- `switchFilming` still has a wrapper written by hand, because a switch changes the Image addresses.
- The contract test does not check the operations that all datasets share (`APP_OPERATIONS`). Their server tests ask them directly.

Amended 2026-12-04: the code moved in the layout change. `client/dataset-api/ask.ts` is now `client/common/data/dataset-api/ask.ts`.
