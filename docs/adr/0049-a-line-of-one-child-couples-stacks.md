# A line of one-child Couples stacks in one column

Before this decision, a child with no Sibling stood under the middle of the **Tie** of the parents. Each generation of such a line moved half a Couple to the side. ADR-0005 gave the same result above Root: the lone pyramid shifted a half slot each generation. A long line of ancestors or descendants became a diagonal staircase, and it took much width.

Decision: the Couple of a lone child stands directly under the Couple of the parents. A husband stands under his father, and a wife stands under her mother. So the line stays in the two columns of one Couple. The **Drop** still starts at the middle of the Tie. The **Bar** bends from the Drop to the **Leg** of the child, with the rounded corners that the connector already draws.

The rule applies in three places:

- An ancestor Couple whose bloodline child has a spouse with no bloodline ancestry. This replaces the half-slot shift of ADR-0005. Nothing else needs the width there. (ADR-0050 widens this: an ancestor Couple stacks whenever the pyramid on the other side does not need the space.)
- The parent Couple of Root when Root has no Sibling. With Siblings, the Tie stays over the middle of the Bar.
- A primary Couple of Root or of a Descendant with exactly one shown child.

Only a child with a shown spouse stacks. A lone child with no shown spouse needs no second column, so it stays centred under the Tie (Heikki, 2026-12-09).

The side of a person in their own Couple decides the column: a husband stands at the left end, and a wife at the right end. A person with no marriage gets the side from their sex.

This resolves "A line of descent in one column" in `.scratch/someday.md`.

## Considered options

- **The bloodline parent over the child, whatever the sex of the child.** Rejected: a line through a mother then moves one Couple to the side. The line takes the width of three cards, not two.
- **Stack every lone child, also one with no shown spouse.** Rejected: such a child takes no extra width under the Tie, and a sideways child looks odd (Heikki, 2026-12-09).
- **Center the child under the Tie** (the earlier rule). Rejected: it is the staircase.

## Consequences

- A balanced pyramid does not change. When both sides of a Couple have ancestry, the full shift of ADR-0001 applies.
- Two or more children under a Couple do not change. The sibship stays centred under the Tie.
- The Drop of a stacked line is not over the child. A short horizontal Bar joins them.
