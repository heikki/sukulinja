# Vertical drops with unified directional Tie placement

The ancestor layout makes each parent **Drop** fully vertical at each depth. The Tie is to one side of the column of the bloodline child. The sex of the child sets the direction. The parents of a male ancestor fan to his left. The parents of a female ancestor fan to her right. The bar goes horizontally from the X of the Tie to the column of the child. So the drop stays vertical, and the bar does the horizontal work. The size of the shift grows with the number of levels above: `(2^max(1, levels − depth) − 1) × half-slot`. That is a half slot at the top row, 1.5 slots one row lower, 3.5 slots two rows lower, and so on.

The same rule applies at depth 1, also when the **Aunts/Uncles** make the sibship wider. The Tie stays at the directional shift. The bar goes to the Aunt or Uncle farthest from the Tie. This rule puts each Couple as near to the chart center as the space between Couples allows. It keeps the great-grandparents of each Couple centered on that Couple. It also gives the upper pyramid sufficient horizontal space to keep the columns of gen-N+1 separate.

**Root** has a pin at chart X = 0. The pyramid moves left or right of Root, and does not center again. In each Couple, the distance between the spouses is one Couple pitch. The Couple pitch is a little less than one slot, because the couple gap is narrower than the normal gap. The extents of the subtrees grow only outward from the chart center.

_ADR-0005 refines this rule. The size becomes a half slot when the sibling subtree of the Couple is empty. Uneven ancestry has no counterweight to spread against._

_ADR-0049 replaces that half slot. When the sibling subtree is empty, the parent Couple stands directly over the Couple of the child._

_ADR-0050 replaces the size of the shift. The real shape of each pyramid now sets it._

## Considered options

- **Always put the Tie at chart-X = 2 × ancestorChartX** (a fully symmetric pyramid). Rejected: it makes long L-shapes at depth 1 when Aunts/Uncles make the sibship wider.
- **Put the Tie at the middle of the bar at depth 1, and use the directional rule at depth ≥ 2** (the earlier rule with two cases). Rejected: with the middle-of-bar rule at depth 1, the grandparent Couple moves far from the chart center when the Aunts/Uncles are mostly on one side. The new unified rule keeps each ancestor Couple as near to the chart center as one slot allows. The bar absorbs the remaining horizontal space.
- **Always put the Tie at the middle of the bar.** Rejected: at depth ≥ 3, adjacent ancestor columns of gen-N+1 collide.
- **Always use an L-shape** (the drop bends to land at the middle of the bar at each depth). Rejected: vertical drops look cleaner, and the bar can do the horizontal work.
- **Doubling tilt** (the original `kidOffset = 2 * kidOffset + sign * 0.5`). Rejected: the columns of the bloodline collided at depth ≥ 4.

## Consequences

- The builder of the childhood Family takes only the depth and the sex of the bloodline child. It never looks at the width of the sibship. The directional shift of the Tie comes from the child only. The rest of the row does not change it.
- The Tie of each Couple is at the directional shift above. The sex of the bloodline child sets the sign. The size grows exponentially with the number of levels above. The bloodline child stays on its own column.
- The Bar of the sibship covers the X of the Child anchor and the X of each child. So a sibship with one child at depth ≥ 2 still draws a horizontal line from the Drop to the Leg of the child. A wide sibship at depth 1 goes from the Tie to the farthest Aunt or Uncle.
