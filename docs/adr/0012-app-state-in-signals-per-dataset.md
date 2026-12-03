# App state in signals, built per dataset

The screens of a dataset share some data, such as the **Selected person** and the Links of that person. Before, the element that loaded the data held it. Other elements got it through a property, an event or a direct call between elements. Tests could not check any of it without the DOM.

Now app state is in `@lit-labs/signals` stores.

- **One store for each concern,** in `src/client/state/`. Each store has the name of what it holds, not of what reads it. `selected` holds the Selected person, the details and the Links of that person. `viewer` holds what the **Scan viewer** shows. `chart` holds the people and families of the dataset, and **Root**. Screens read the people from `chart`. Nothing passes the people down to them. Amended 2026-12-03: `tree` holds the people and families of the dataset (the **Tree**), and `chart` holds only **Root** and the selection. Screens and the chart read the people from `tree`. Before, about ten screens without a chart read them from `chart`.
- **Elements read signals in `render()`** through the `SignalWatcher` mixin. They render again when what they read changes.
- **Stores change through verbs, not through events.** The readers of a signal can only `get` it. A verb that changes two stores sets the order itself. Where a verb can do the work, the code uses no `effect()`.
- **Dependencies between stores go one way.** `viewer` reads `selected`, and `chart` reads both. `tree` reads no other store. `chart`, `personEdits` and `viewer` read it. The opposite direction never occurs.
- **The app builds the stores for each dataset.** `openAppState(api)` builds the stores over the Dataset API of the dataset. The app provides them with one `@lit/context`, `appState`. When another dataset opens, the app builds a new set, so nothing needs a reset. Tests build one set over `memoryDatasetApi`.
- **`state.chart.select(id)` is the only way to select someone.** It waits for a change that is pending in the Scan viewer. Then it moves `selected`, and then it tells `viewer`. The viewer continues with a person chosen in it, or closes. A person that the chart does not draw becomes Root (ADR-0011). `makeRoot`, `pick` (a person chosen in the Scan viewer), `step` (from an arrow key, without a change to the dock and the view) and `follow` (Back and Forward) use the same order of steps. The element that draws the chart attaches as the `ChartView` of the store. It tells the store whom it draws. The store tells it where to move and what to write into the URL. So tests check the order without the DOM.

## Considered options

- **`@state` in each element, and events, as before.** Rejected: this is what the change replaces. The Dataset API went down through three levels of properties. There were about 24 event types, some on `window`. A direct call from tree-view into the panel gave it the Links of a Mark.
- **Singletons at module level,** as in ADR-0004 of karttapallo. Rejected: they would need a reset between datasets, and tests would share them.
- **One context for each store.** Rejected: it needs more wiring and gives nothing at this size.
- **Pass state down as a property.** Rejected: that keeps the drilling through levels.

## Consequences

- An element reads `this.state` only after it connects, when `@consume` has the answer from the app.
- The app provides the context through a `ContextProvider`, not through `@provide`. The dataset chooser has no state to provide, and the field of `@provide` cannot be null.

Amended 2026-12-04: the code moved in the layout change. `src/client/state` is now `src/client/common/state`.
