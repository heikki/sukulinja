# A dataset operation is defined once

The screens of a dataset ask the app for things: a person, a Mark, a new Entry, a new Reminder. Before, each such request was in five places:

- a `DatasetApi` member;
- the HTTP call with its URL in the client;
- a copy in the memory fake;
- a body parser in a route file on the server;
- a handler that called the module.

Both sides declared the request shapes under the same names, so they could drift apart. One new operation (the text of a Citation) touched 17 files.

So now an operation has one definition, in `src/common/operations/`.

- **One table, by name.** `OPERATIONS` maps the name of each operation to these things: how the app reads its request (`read`, which gives its input or null), what it expects (for the words of the 400), and the type of its answer. Each context has its own file (tree, facts, citations, photos, reminders, changes, assistant). The request types (`MarkTarget`, `EntryAt`, `EntryEdit` …) are there, for both sides.
- **The name is the route.** Each operation is `POST /d/<slug>/api/<name>`, with its input as a JSON object and the ids in the body. The server reads the body with the `read` of the operation before any handler sees it. So no route parses paths or bodies of its own. Only the webview of the app calls these routes, so their shape could change freely.
- **The server answers through a handler.** `serveOperations` (`src/server/operations.ts`) takes one handler for each operation, and the type requires all of them. A handler gives its output, or throws a `Refusal` with its status: 400 for refused, 404 for not found, 409, and 502 for a failure of Astia. An answer of nothing is 204. A streamed operation (the Links of a person, the turn of the assistant) gives one JSON value on each line.
- **The client asks by name.** `openDatasetApi` sends the input of each `DatasetApi` method to its operation. `DatasetApi` itself does not change, so no screen or state changed with it. (ADR-0041 amends this: the type of the client now comes from the table.)
- **What all datasets share works in the same way.** These are operations too, in their own table (`APP_OPERATIONS`, `app.ts`), at `POST /api/<name>`: the parishes of the install, the church books of a parish and their downloads, the Scan cache and the key of the assistant. The client asks them through `openAppApi` (`client/dataset-api/app.ts`). The app state carries it as `app`. So a refusal reaches the page with the words of the server, as for a dataset. The page numbers of a Volume also belong to the install, but the client asks them of a dataset (amended 2026-11-24). The person only works on them with a tree open, and the memory fake and its contract test cover them there.
- **Not everything is an operation.** Files go as they are. The file of an Image or a Photo is a GET by URL. The addition of a Photo sends a form (`POST /d/<slug>/api/addPhoto`). The re-scan of a Volume stays an Astia route next to its Images. The dataset life cycle (import, export, delete) belongs to the registry, with its own adapter.

## Considered options

- **Keep the REST URLs, with the method and the path pattern in the table.** Rejected: the table would grow, and the path parsing would stay, for URLs that nobody else reads.
- **A schema library (zod) for `read`.** Not now: each hand-written reader is a few lines and adds no dependency. When the write tools of the assistant (ticket 06) need JSON schemas for operations, look again at one schema that generates both.

## Consequences

- A new operation is an entry in the table of its context, a handler, and a `DatasetApi` (or `AppApi`) method. That is three places, and the type checks that the handler exists. (Since ADR-0041, the method comes from the table, so it is two places.)
- `src/client/dataset-api/contract.test.ts` checks the HTTP adapter against the real server. The route tests of a server ask operations by name.

Amended 2026-12-04: the code moved in the layout change. `src/common/operations` is now `src/shared/operations`; `src/server/operations.ts` is now `src/server/common/operations.ts`; `client/dataset-api/app.ts` is now `client/common/data/dataset-api/app.ts`; `src/client/dataset-api/contract.test.ts` is now `src/client/common/data/dataset-api/contract.test.ts`.
