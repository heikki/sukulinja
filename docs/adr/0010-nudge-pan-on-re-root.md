# Nudge the pan on re-root so the new chart stays in view

The **Pin** keeps **Root** at the screen pixel that the viewer clicked. This makes the **Move** coherent. But the Pin knows nothing about the extent of the new chart. So a click on a box near an edge puts most of the new **Hourglass chart** off the screen. Now, after a Root **Relayout**, the viewport applies a **Nudge** on top of the Pin. The Nudge works on each axis separately. It uses the **Comfort region** (the Root row and the Parent row) and the extents of the full chart. It measures them against the canvas, padded by the current fit margin.

- **The chart fits the canvas:** if nothing clips, the Nudge does nothing. If an edge clips, the Nudge centers the full chart.
- **The chart is too large:** if the Comfort region clips, the Nudge centers it. If the region itself is too large, the Nudge centers the column of Root. Then the Nudge pulls the chart so that its edge never leaves empty canvas on one side while the other side clips. For example, a Root with nothing below stays near the bottom, with its ancestors above it. It does not stay at the top with an empty half screen below.

The Nudge is a pure function of the transform after the Pin, the region in chart coordinates and the size of the canvas. It is in `viewport/transform.ts`, with unit tests next to the other transform helpers. `tree-view` gets the region from the emitted boxes and gives it to the viewport. So the viewport knows nothing about the structure of the chart. `applyPendingPin` adds the Nudge to the same pan that it calculates, before `settle()` plays the **Move**. The Move is a FLIP in screen space from the old position of each card to its new position. So the slides of the remaining cards already carry the camera shift on the one timeline of the Move. There is no separate camera animation, and cards and edges stay together frame for frame (ADR-0009).

Rules:

- **Only pan.** The Nudge never changes the zoom. If the region is too large on an axis, the Nudge centers the column of Root on that axis, and the ends clip. But first, the Nudge pulls the **Core** back inside the margins if it fits. The Core is Root, the spouses of Root and all descendants. If that is too large, the Core is Root and the spouses only. So the clip falls on the siblings and the Parent row, not on a spouse or on the branch of a child. Without this rule, a Root row that was thousands of px wide, with a spouse a few hundred px to one side, centered Root. That pushed the spouse off the screen while the other side was empty.
- **Only for a change of Root and for the first view.** When a dataset opens, the app centers Root and then nudges in the same way. A pan or zoom from the URL still has priority there. The app does not write the first pan to the URL. A change of the **Generation limit** keeps its silent pin. The view must not move while the viewer changes Generations.
- **A pan that the URL restores has priority.** Back/Forward and shared links land exactly on the stored pan (ADR-0004). The Nudge runs only when no restored pan waits.
- **A zero Nudge does nothing.** An axis that fits does not change. So a click that clips nothing moves nothing. There is no extra pan and no extra settle.
- **The same URL path as the Pin.** The follow-up `replaceState` in the `onSettle` of the Pin writes the nudged pan. So the flow of a push and then a replace does not change. History still has one entry for each click.
- **The Planner measures travel without the Nudge.** The Nudge moves each card on the screen by the same amount. But ADR-0008 pairs repeated cards with "nearest first", and lets the "farthest traveller" jump. Both measured absolute screen px. Before the Nudge, that was equal to the travel relative to the card that the Pin keeps still. Now the viewport reports the shift of the Nudge (it reads it one time for each settle). The Planner subtracts it from both. So a Nudge never changes which cards slide or jump. Without this, the clicked card itself could fade out and in again. Its Nudge shift made it look like the farthest traveller.
- **The Schedule owns the timing.** The duration of the Move grows with the travel of the remaining card that goes farthest. That travel includes the Nudge. So a long Nudge moves smoothly and does not jump.

## Considered options

- **Always center the new Root again.** Rejected: each click moves the clicked box, also when the chart already fits. So the clicks are no longer stable.
- **Shift only until the clipped edge reaches the margin.** Rejected: the region then stays against one edge, with a wide empty band on the other side. When the Nudge centers the clipped axis, it balances the view.
- **Protect only Root and the spouses.** Rejected: it stopped when a spouse touched the margin. The children of that marriage were cut off while the other side was empty. The descendants are the next important thing to show.
- **Center Root on an axis that is too large, and stop.** Rejected: on a very wide row, it clips a spouse as easily as a distant cousin, although the couple fits easily.
- **Use only the Comfort region.** Rejected: two rows almost always fit. So the Nudge did nothing while the ancestors above were cut off and the canvas below the Root row was empty. The extents of the full chart let the Nudge see both.
- **Fit the full chart (`fitTo`).** Rejected: it changes the zoom, which belongs to the viewer.
- **A real camera animation** (the pan eases on the pan layer while the cards slide in chart space). Rejected: it needs a second timeline, a Move in chart space and a delayed URL write. It gives the same look as the shift inside the Move. Also, with two clocks, the chart could drift under the cards.
- **Nudge after the Move lands.** Rejected: the chart stays in the wrong place for the full slide. The correction looks like a second, separate motion.
- **Only the Pin (the old behaviour).** Rejected: after a click near an edge, the new chart stays off the screen.

## Consequences

- **Root** stays still during the Move only when the Nudge is zero. The guarantee of the Pin is now "unless the chart would not fit".
- Because the Nudge centers, the shift jumps from zero to about half of the free space when an axis clips by one pixel. The fit margin is the only threshold.
- `tree-view` owns the definition of the Comfort region, not the viewport. So a change of what must stay visible (for example, to include near descendants) is a change in one place. The extents of the chart come from the current measurement port of the viewport.
