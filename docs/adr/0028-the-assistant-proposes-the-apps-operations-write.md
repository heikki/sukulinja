# The assistant proposes; the app's operations write

At first, the assistant (ADR-0025) only read. Heikki (2026-11-15) wanted it to make changes too, decided in the conversation itself. He asks in his own words, it proposes, and he applies what he agrees with. One example: link the Facts of a person to the Citations of that person that say the same thing.

- **A write tool only proposes.** Each write operation in the catalogue (`assistant/operations/`) names one of the operations of the dataset (ADR-0027: `addFact`, `editFact`, `support`, `editPerson`, `move`, `remind`). It builds the request body that a form would send, with a label for the person and the reason that Claude gives. At the proposal, the `read` of that operation checks the body. Nothing is written. Claude can also take back an item that it proposed.
- **Apply goes through the handler of the operation.** The route calls the same handler. So the rules of the operation decide, and it writes its Change, as for a form. The ticked items run in order. When the app refuses one (a rule says no, or the dataset changed), it reports the words of the app, and the others continue. Claude gets to know what was applied with the next question.
- **A Change made in this way says so** (`changes.via = 'assistant'`, schema 9). Apply runs the operations inside an `AsyncLocalStorage` scope (`changes/via.ts`), and `changes.add` reads it. This covers each path that writes a Change, also that of the Citations, which the app writes outside the services of the dataset. Edits by hand at the same time run outside the scope and get no mark.
- **People who can be alive stay left out** of writes too. The app refuses an item on such a person, or a move of someone into a family that has one, unless that person is on the screen.
- **When the person applies more than 10 items at one time, the app copies the database first.** It runs `VACUUM INTO` to `backups/<time>.sqlite` in the dataset folder. It is the full database, with the Changes, and it is fast. The app does not copy media files, because no write operation touches them. To restore, close the app and replace `db.sqlite` with the copy.
- **The app keeps a Proposal with its conversation**, only in memory, and forgets it with the conversation.

Amended 2026-11-15: in addition to reads and writes, _show_ operations (`operations/show.ts`) move what the person sees. They select someone, or open one of the sources of a person in the Scan viewer. They change no data, so they do not wait for Apply. The turn tells the app where to go (`shown`, an `On`). The app goes there as its lists do, and the answer says so in a line. The app cannot show a person that it leaves out.

Amended 2026-11-15: for changes across many people, a write with a batch label (`many`) also has a `_many` tool.

- It proposes up to 200 of its changes as one item. The label gives the count, and the item shows three examples. The app leaves out the changes that it cannot propose, and tells Claude.
- The `_many` tools are not strict. An array of the full input of a write makes a grammar that the API refuses as too large. So the app checks their input against its schema when they run, and refuses to Claude an input that does not fit.
- Apply runs each change of an item and counts each refused change. An item is applied if any of its changes went through.
- A write can chain steps after its operation, on what the operation answered (`then`). So the app immediately supports an added Fact with its sources.
- Claude goes through many people in parts, one batch for each answer.

Heikki considered a fixed matching rule that the app runs, and put it aside. The judgement of Claude already did this well. Only the scale was missing.

Amended 2026-12-02: an item can be on the person that an earlier item of the same Proposal adds (`personOfItem` of `add_relative`). So Claude can propose a line of new people at one time. Apply puts in the id that the earlier item made. Until that item is applied, the app refuses the later one. Each step in `then` runs on what the operation of the item answered, not on the step before it. A step that fails no longer undoes the count of the item. Its operation went through, so the item is applied, and the app reports the failed step.

## Considered options

- **Pass `via` explicitly** through each service and through the Change path of the Citations. Rejected: the signature of each service would change for one caller.
- **A GEDZIP backup**, as the spec first said. Heikki rejected this: a GEDZIP holds only what the GEDCOM export writes. So the Changes and the tables of the app would be lost. It is also slower.
- **One schema library for both the `read` of the operation and the input of the tool** (ADR-0027 left this open). Not now: the input of a tool has a shape for Claude. For example, the fields of an edited Fact that do not change can be null, and the tool adds `reason`. So the input maps to the body of the operation, and is not a copy. The `read` of the operation still checks each body.
- **A Restore in the app**: later, if people use the backups. The registry already replaces the database of a dataset on import.
