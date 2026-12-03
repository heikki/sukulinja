# A write names the data that it changes

This amends ADR-0041.

After a write, the client must read some shown data again. Before this decision, each store decided this by hand. About 15 call sites called `chart.relinked`, `chart.reloadPeople`, `selected.refresh`, `photos.refresh` or `reminders.reload` after their writes. Some stores got hooks (`saved`, `tagged`, `treeChanged`, `applied`) only to reach the chart. A new write could easily forget one of these reads.

Heikki decided (2026-12-02):

- **The operation table names the changed data.** A write operation uses `writes(doing, expects, read, changes)` in place of `answers`. `changes` is a list of `Shown` parts: `cards`, `tree`, `person`, `photos` and `reminders` (`common/operations/operation.ts`).
- **One place reads the data again.** `openAppState` wraps `DatasetApi` and `AppApi` with `rereading` (`client/state/refresh.ts`). After a write succeeds, the call waits until the named parts are read again, and then it gives the answer of the write. A failed read keeps the old data, and the write still counts as done.
- **The stores do not read the data of other stores again.** A store can still update its own data from the answer of its write. For example, Reminders adds the new Reminder, and the Scan viewer reads the citations of its Volume.

## Consequences

- A new write declares what it changes in its table row. Its store adds no reads for other stores.
- `deletePerson` names nothing. The chart must move Root and the selection away from the person before it reads the tree (`Chart.removed`).
- A save of an Entry now reads the Selected person again also when the Entry does not name that person. The read is one person, so it costs little.
- `applyProposal` reads the tree, the Selected person and the Reminders also when the app refused every item. The table cannot name data that depends on the answer.
- Some writes waited for no read before. Now each write waits for its reads, so a save ends after the panel and the chart show the change.

Amended 2026-12-04: the code moved in the layout change. `common/operations/operation.ts` is now `shared/operations/operation.ts`; `client/state/refresh.ts` is now `client/common/state/refresh.ts`.
