# The shape of a pyramid sets its shift

ADR-0001 gave each ancestor Couple a shift of `(2^n − 1)` half slots, from the depth of the chart. That size is right for a full pedigree. ADR-0005 removed the shift when one side has no ancestry at all, and ADR-0049 then stacked such a line in one column. A side with a small but not empty ancestry still got the full shift. For example, a father with a line of five generations and a mother with only her parents put the two pyramids about 15 slots apart. The stacked line made the gap clearer, because the deep side now takes only two columns.

Decision: the layout measures the **Pyramid shape** of each side and moves the pyramids only as far apart as they need. The two sides of a Couple never mix (Heikki, 2026-12-09).

- Each parent Couple first takes its stacked place (ADR-0049). The father stands over a husband, and the mother stands over a wife. A lone parent stands over the person.
- When both the husband and the wife have ancestors, the Tie between them divides the two sides. The whole pyramid of the husband stays left of the Tie on every row. The whole pyramid of the wife stays right of it.
- Each side moves outward only as far as its own widest row needs. A side with no ancestors does not divide anything, so a stacked line can reach over it.
- The two sides can come as near as the two cards of a Couple. A normal gap there would push a lone parent a little off the column of its child, and the line would bend slightly (Heikki, 2026-12-09).

The rule applies to every ancestor Couple at every level, and to the Father and the Mother on the **Parent row**. It replaces the depth-based size of ADR-0001 and the empty-side rule of ADR-0005.

## Considered options

- **Keep the depth-based size, with a smaller size for a shallow side.** Rejected: a shallow side can still be wide, and a deep side can be narrow. Only the shape tells.
- **Move the pyramids apart only where their rows overlap** (a contour on each row). Rejected: a deep line could then reach over the other side on a row where that side is empty. The two sides of the family then mix.
- **Measure one width for each subtree.** Rejected in ADR-0005: one width is too large for most rows, or too small for one row.

## Consequences

- A full pedigree gives nearly the same layout as ADR-0001. The size now uses the Couple pitch, so it is a little narrower.
- The layout measures the shapes again at each level. The pyramid has at most five levels, so the work is small.
- `ancestorLevels` and the empty-side flag are gone from the build.
