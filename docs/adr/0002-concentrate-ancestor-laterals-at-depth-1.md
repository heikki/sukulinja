# Concentrate ancestor laterals at depth 1

The chart draws all lateral context in the **Ancestor stack** only at depth 1 (the parents of Root). This context is the Aunts/Uncles, the non-Primary spouses (step-families) and the Half-siblings. Ancestors at depth ≥ 2 show only their bloodline Couple. They show no step-spouses, no full siblings and no half-relatives. This narrows the earlier promise in GLOSSARY.md. It was "one ring of lateral context for each generation". Now it is "one ring at depth 1 only".

The change keeps full detail for the parts of the chart that users really use. These are the siblings of your parents, your half-siblings and the other marriages of your parents. It removes the noise in the upper pyramid, such as great-great-uncles or the third wife of a great-grandfather. That noise makes charts larger and does not help the user understand them. The change also fits the new bloodline pyramid (see ADR-0001). With no laterals at depth ≥ 2, the pyramid is a true recursion of `{bloodline Couple → two parent Couples}`. Above depth 1, the rule that subtree extents grow only outward is then always true.

## Considered options

- **Laterals at each depth** (the old promise). Rejected: it is noisy. The propagation of slot widths at deep generations adds width that nobody needs.
- **Depth ≤ 2** (one more ring). Rejected: it still includes great-aunts, great-uncles and the step-families of great-grandparents. Most users do not know these people.
- **Keep step-spouses at each depth, but hide their children.** Rejected: a lone step-spouse box without its context is confusing. Users do not know who the person is.

## Consequences

- At depth ≥ 2, the PB of an Ancestor holds only the bloodline person and the childhood Family of that person. It has no slot for marriages, no step-families and no full siblings. Only depth 1 builds step-families.
- The Step-fam fan at depth 1 puts the non-Primary marriages of each parent on the side of that parent, past the parent Couple of Root. The marriages of the Father are all past the left edge of the bloodline footprint. The marriages of the Mother are all past its right edge. On each side, time sets the order. The marriages nearest in time are nearest to the parent. Marriages farther in time fan farther out.
- The "rule of thumb" in GLOSSARY.md becomes: the bloodline up and down, with one ring of laterals _at depth 1 only_ in the Ancestor stack.
