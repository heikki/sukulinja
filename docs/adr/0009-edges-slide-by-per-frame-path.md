# Edges slide by rewriting their path each frame

The **Move** must slide each edge together with the cards that it joins. The macOS app renders in WKWebView (the native renderer of Electrobun). This prevents both declarative ways to do it:

- **Animate `d` through Web Animations.** WebKit does not support `d` as a CSS property: `CSS.supports('d', 'path("M 0 0 L 1 1")')` is false. So WebKit drops the animation without an error. The lines jump to their new place while the cards slide, and they look detached. It only worked in Chromium, where developers usually debugged the chart.
- **A transform on a unit segment** (`M 0 0 L 1 0`, stretched by `scale(length, 1)`). WebKit rasterizes an element with a transform animation at its local size, and then stretches the result. So the anti-aliased ends of a segment of one unit become long fades past the end points.

Decision: the path of an edge always holds its real geometry. During a Move, a `requestAnimationFrame` loop moves the points of each sliding edge from old to new, and builds its `d` again from them. The points are the ends of a **Tie**, and the top of the Drop, the height of the Bar and the feet of the Legs of a **Sibship connector**. The loop also builds the rounded corners, so they stay round during the slide and do not stretch.

The timing comes from a Web Animation without a target (a `KeyframeEffect` with no target). It uses the delay, the duration and the easing of the Move. Each frame reads its eased `getComputedTiming().progress`. The cards animate on the same timeline and with the same timing function. So the lines and the cards stay together frame for frame. Its `fill: 'both'` keeps the progress at 0 during the delay and at 1 after the end.

The loop writes the attribute that Lit also owns. When the Move ends or is cancelled, each path gets back the value that Lit rendered. There is one exception: Lit wrote a newer value in the meantime. Lit does this only when the geometry changed. The loop detects it when the attribute is not equal to the last value that the loop wrote. Cancellation is synchronous. So the first frame of a new relayout that replaces the Move never sees an old path.

## Considered options

- **SMIL `<animate attributeName="d">`.** WebKit supports it. But it is outside Web Animations. So the easing of the cards and the cancellation of a replaced Move would need a second timing mechanism.
- **Render the chart from state in each frame.** This is correct everywhere. But it renders each card again for each frame of each Move.
- **Write `d` in each frame from the progress of a Web Animation (chosen).** It is sharp in each engine, and the timing stays in the one place that the cards already use.

## Consequences

- `rAF` must run for the lines to move. In a hidden tab or in a WKWebView that is not on the screen, the lines stay at their start positions until frames start again. Then the loop moves them to the end immediately. Nothing paints in those states in any case.
- The driver is in the `anims` of the Move. So the controller watches its `finished` together with that of the cards.
