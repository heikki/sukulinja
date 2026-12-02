# View state lives in the URL hash, written on settle

The URL hash holds the view state of the chart: **Root**, pan and zoom. The format is `#/person/<id>?pan=X,Y&zoom=Z`. Only a change of Root uses `pushState`. Pan and zoom use `replaceState`. Neither parameter is in the URL until the viewer really shows a view that is not the default. So the first visit to a dataset stays at `#/person/<id>`. The **Generation limit** is not view state. It is the Generations preference of the viewer, next to Appearance, and only Settings changes it. So Back/Forward does not change it.

One seam in `tree-view` writes the three parts. A small pure module (`url-state`) owns parsing and building. It clamps values to limits, drops a value with an error, and keeps pan and zoom after their first write. The viewport gives an `onSettle` notification. It fires at these times:

- when a gesture stops: a drag ends its fling or its spring back within the pan limits, or a wheel zoom or a pinch stops (the wheel after a 200 ms debounce);
- when a fit from a double-click lands;
- when the pin of a re-root applies.

The viewport itself knows nothing about URLs.

A change of Root pushes a hash entry. Then the `onSettle` of the re-root pin follows with a `replaceState` that adds the pan. This path has two steps: first a push of Root and zoom, then a replace that adds pan. It matches the real data flow, because `updated()` calculates the new pan after `pushState`, not at the same time. And each history entry ends with the pan after the pin, so Back/Forward restores it.

A change of Generations still moves the view, because its reflow pin keeps Root on the screen. So it uses a silent version of the pin that does not fire `onSettle`. The click handler waits for `updateComplete` and writes the pan after the pin one time. The flags `hasUserPan` and `hasUserZoom` decide if `buildHash` includes each parameter. A URL load or a settle that is not silent sets them. They stay set for the rest of the session.

## Considered options

- **A real query string (`?zoom=Z#/person/<id>`).** Rejected: it puts the view state in two parts of the URL. Tools (and humans) can easily cut off one half. It goes to the server and shows in access logs. It needs both `hashchange` and `popstate` to sync again.
- **Path segments in the hash (`#/person/123/g/2/p/120,-80/z/0.85`).** Rejected: the order matters, and a fifth parameter is difficult to add. It also breaks the shape of the current route `#/person/<id>`.
- **One packed view token (`#/v/123,2,120,-80,0.85`).** Rejected: it is compact, but it depends on positions. A person cannot read the URL. Debugging needs a decoder. A rename or a removal of any field breaks the encoding.
- **A hash with a query suffix (`#/person/<id>?pan=X,Y&zoom=Z`): chosen.** It keeps the current route. The parameters are independent. Each one is easy to add, drop and round-trip. All state stays in the hash, so nothing goes to the server.
- **Write all four parts on each change, also on the first auto-fit.** Rejected: the URL of a new dataset would immediately get `?pan=…&zoom=…`, also when the viewer did nothing. Pan and zoom calculated from the canvas size of the sender would land off the screen for a recipient with a smaller window. The write path would be simpler, but the URLs would not tell the truth.
- **The Generation limit in the hash as `gen=N`.** Rejected: it is a preference of the viewer, not a place in the tree. The app runs in a webview with no address bar, so nobody shares links with it. A preference in the hash too would disagree with itself on Back/Forward.
- **`pushState` for each interaction, so Back undoes drags and zoom changes.** Rejected: one wheel scroll or one drag would make the history stack very large. Viewport noise would hide the real Root navigation. The chosen rule keeps the back/forward stack readable: a push only for Root, and `replaceState` for pan and zoom.
- **Remove pan and zoom when they are equal to the auto-fit values.** Rejected: the auto-fit values are floats from the canvas size. A comparison for equality at write time is fragile. A browser resize that changes the layout would change the result of the comparison later. When the app keeps pan and zoom after their first write, it needs no float comparison.
- **One push that already includes the pan after the pin.** Rejected: `applyPendingPin` calculates the new pan in the next `updated()` cycle, not at the same time in the click handler. A calculation in the click handler would copy the pin math. If the app moved the `pushState` to the next frame, the navigation entry could fail to occur. Two writes (`pushState`, then `replaceState`) follow the real data flow.
- **Encode `pan` as `pan=x%2Cy` with `URLSearchParams.toString()`.** Rejected for the build side: RFC rules allow a comma in a query string, and an unencoded comma is much easier to read. The parse still uses `URLSearchParams`, because it decodes both forms. But the build puts the parts together by hand.

## Consequences

- `url-state.ts` is the only source of the encoding rules. Each change to precision, clamping, removal of defaults or the order of the parameters goes through `parseHashView` and `buildHash`, and their test file. Tree-view treats the hash as an opaque string that goes through that module.
- The settle surface of the viewport (`onSettle`, and the `silent` option on `beginReroot`) can serve any future need for the URL to hold view state. It does not join the viewport to URLs. To add a fourth parameter later, extend `url-state`, pass the value through `buildCurrentHash`, and fire `onSettle` from the correct place if the value changes during a gesture.
- A re-root now writes two times, but only the `pushState` makes a history entry. The `replaceState` after it changes that same entry. So the back/forward stack still has one entry for each click. Each entry holds the pan after the pin, so a navigation to it restores the same view.
- When pan or zoom gets into the URL during a session, the app continues to write it. This is also true when the value goes back to the auto-fit value. So URLs are a little longer than necessary. But this removes a type of bug where the URL disagrees with the view because of float equality.
- Links fix the encoding. The parameter keys (`pan`, `zoom`), the shape `pan=x,y` with integers and a comma, and the zoom format with two decimals and no trailing zeros are now part of the external contract of the project.
- The app reads a hash that still holds `gen` from before as an unknown parameter, and ignores it.
- The app opens again where the person left it. A short time after each change, the page sends its URL to the server of the app. The server keeps it in `state.json` next to the window frame. The next launch opens on that URL. If its dataset was deleted, renamed or built by an older schema, the launch opens on the chooser.
