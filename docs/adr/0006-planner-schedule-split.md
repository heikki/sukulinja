# Separate the Transition's Planner (what moves) from its Schedule (when)

The **Transition** from one chart to the next has two independent parts behind the `TransitionController`.

The **Planner** (`transition/planner.ts`) is pure. It gets the previous and the next **Hourglass chart**, the kind of **Relayout**, and a mapping from chart to screen. It decides _what_ happens to each box and edge. `captureFirst` records the old screen positions. `planTransition` puts each box and edge in exactly one phase:

- boxes that stay go into the **Move** set, with screen positions from and to;
- new boxes go into **Enter**;
- boxes that go go into **Leave**, as **Ghosts** (ADR-0008).

The Planner has no timing.

The **Schedule** (`transition/schedule.ts`) is a separate policy. It gives each phase its timing: a delay, a duration and an easing for each fade of **Leave** and **Enter**, and for the slide of **Move**. It is the only place for _when_. It stays separate from the Planner, so a person can tune the animation without a change to the geometry.

The two never refer to each other. `applyMove` drives the Move with the `move` timing of the Schedule through Web Animations, as a slide with two keyframes, from and to. Edges follow with the same timing, frame by frame (ADR-0009). The element copies the `enter` and `leave` timings of the Schedule into CSS custom properties (`--sl-enter-*`, `--sl-leave-*`). The fade animations read them. The delay of the **Enter** fade covers the full Move (its delay plus its duration). So new boxes fade in only after the remaining boxes slide into place. The sequence "fade out, then slide, then fade in" comes from a plain CSS `animation-delay`, without JS control. The controller joins the two parts. It asks the Planner _what_, and reads _when_ from the Schedule. It owns the life cycle: the capture, the pin handshake, the cancellation and the clear timers. The durations of the timers come from the Schedule.

The app ships one `transitionSchedule`. It takes the screen travel of the remaining box that goes farthest. So the duration of the Move grows with the distance, between a minimum and a maximum. The Enter delay covers the result. The controller calculates the Schedule for each relayout from the plan of the Planner. The split stays, however many schedules exist. It is the boundary that keeps _when_ out of the pure, tested geometry. If the feel must change some day (for each viewport or for a user preference), a replaceable Schedule can come back without a change to the Planner.

## Considered options

- **One module that decides what and when together.** This was the shape before the split: timing constants were in the apply and render code, next to the related geometry. Rejected: a change of the feel meant an edit of the code that calculates the geometry. Also, there was no way to replace the full animation in one step. It would be an `if` through each phase, not a value that you pass.
- **Put the timing into the plan** (each move item and each ghost has its own delay, duration and easing). Rejected: the Planner is pure, and its unit tests check only geometry (two charts and a fake mapping give the expected sets). Timing in each plan item would join the tested core to a policy that has nothing to do with _what_ moves. It would also force the Planner to know about all phases at the same time.
- **Drive Enter and Leave through Web Animations too, so Apply runs all three phases.** This would be uniform. But Enter and Leave are declarative CSS fades from a class. The browser already manages the mount, the extra render of the pin and the suppression for reduced motion. Imperative WAAPI would repeat that work by hand. Rejected: instead, the Schedule reaches both mechanisms. It gives JS timing for the Move and CSS variables for the fades, and it stays the only source of _when_.
- **A split into Planner and Schedule (chosen).** _What_ is pure, testable and has no timing. _When_ is a value that the controller reads. A new timing for the full Transition is an edit of the Schedule only, and never touches the Planner.

## Consequences

- To tune the animation, edit `schedule.ts`. Never edit the Planner or the apply and render geometry. A test fixes `transitionSchedule`: the Leave before the Move, the easing of the Move, the minimum, growth and maximum of its duration, and the Enter delay that covers it. So an edit cannot change the feel without notice.
- The Schedule covers two animation mechanisms: Web Animations for the Move, and CSS custom properties for the fades. It sets all three phases, and the element writes the CSS variables from it.
- A new phase only adds code: a new pure Planner function and a `PhaseTiming` field, set on the Schedule.
- The life of each clear timer (`delay + duration`) comes from the active Schedule. So the app keeps a delayed Enter for its full delayed life, not for a fixed window.
