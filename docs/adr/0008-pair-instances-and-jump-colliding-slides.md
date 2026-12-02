# Pair Transition instances one-to-one, and let colliding slides jump

A Root **Relayout** re-roots the chart. So the **Transition** can match the boxes that stay only by personId or base key.

The first **Planner** used only that identity as the key of its capture. This broke when the chart draws a person or a **Family** more than one time. This occurs with pedigree collapse, or with one person in two roles, for example a step-spouse on the **Parent row** who is also an **Aunt/Uncle**.

- The last copy won the lookup.
- Each new copy slid out from that one position.
- An extra old copy disappeared without a Ghost, because its identity "stayed".
- Edges and boxes each chose their copy independently. So a line could slide one way while its card went another way.

There was a second problem. A re-root can move cards to the other side of an adjacent card. **Aunts/Uncles** change sides of their bloodline sibling when Root goes one generation up or down. A straight slide moved them through the cards between.

Decision: the Planner builds one plan for each Relayout. The plan puts each box and edge in exactly one phase.

- **Pairing** is one to one within a match key. On a Generation Relayout, the key is the **Box key**. On a Root Relayout, it is the personId or the base key. The nearest copy on the screen pairs first. Copies without a pair enter or leave.
- A pair whose slide would go through another sliding card **Jumps**. It leaves as a Ghost and enters again at its new position. All slides use the same easing. So the distance between two cards changes along a straight line, and the test is a check of a segment against an overlap box. The Planner resolves conflicts from the farthest traveller first. So short local slides continue to move, and the long changes of side jump.
- A line slides only if each box that it connects slides: the boxes of its old copy pair with the boxes of its new copy. Emit records these boxes as `attach`. A **Tie** connects its spouses. A **Sibship connector** (the Drop, the Bar and the Legs as one path) connects the parents and each child. So when any part of the tree jumps, enters or leaves, the lines that connect it fade out and in with it. They do not slide with a loose end, and they do not stretch to a card that is not there yet.

The Planner decides Enter together with the rest of the plan, at settle, by instance key. It does not use an identity diff at render. Settle runs in the same microtask chain as the renders of the relayout. So the flags land before the first paint.

## Considered options

- **Keep the identity match, and fix the duplicates.** Rejected: each rule that folds copies into one identity must guess which copy moved. Also, Enter and Leave had a separate calculation, and they disagreed with the Move about the same items.
- **Structural pairing** (match copies by their role path from Root). Rejected: a role can change across a re-root (a step-spouse becomes an aunt). The case that is important to the eye is the short slide, and the nearest-on-screen rule selects it directly.
- **Slide everything, and change the paint order so moving cards go behind.** The app already does this for cards that do not move. But when both cards move, there is no "behind". A pile of cards in the middle of the animation still looks like a fault.
- **Curved paths around obstacles.** Rejected: this is much heavier than the problem. A jump looks clean with the current sequence of out, move and in.

## Consequences

- The `pairs` of the plan (old key → new key) let an Enter fade follow its card when a fast previous Relayout still runs that fade. Without them, the card would jump to full opacity.
- Generation Relayouts have a root, and they never change the order of a row. A test of each root in the Bourbon sample at 1↔2↔3↔5 levels gave no jumps. So level changes slide exactly as before.
- The app draws Ghosts in their own overlay, with the size of the canvas, below the chart. The overlay has its anchor at the screen position of the old chart origin, with the old scale. It is not inside the SVG of the chart. That SVG changes immediately to the extents of the new chart. WebKit (the macOS app) clips what goes outside it, also with `overflow: visible`. So ghosts outside a smaller new chart would be cut in the middle of the fade.
