# Collapse the bloodline-pyramid shift when one parent's ancestry is empty

ADR-0001 sets the directional Tie shift of each ancestor Couple for a balanced binary pyramid: `(2^max(1, levels − depth) − 1) × half-slot`. That size assumes that the sibling subtree of the Couple fans the opposite way as a counterweight. When one parent has no bloodline ancestry, there is no counterweight. Then the lone pyramid moves far from the column of **Root**. The deeper the filled side, the worse the result. For example, a paternal line 4 levels deep with an empty maternal side puts the grandparents about 3.5 slots left of the father. The full pyramid then hangs to one side.

Decision: when the sibling subtree of a Couple is empty, the shift on that side becomes the minimum half slot. The lone pyramid then stays over its bloodline child. When both sides have ancestry, the full size from ADR-0001 does not change. Each parent gets a flag that tells if the spouse in this Couple has known ancestry. So the collapse applies to each Couple separately, and it recurses. Nested unevenness also collapses.

This resolves `.scratch/ancestor-pyramid-sparse-shift`.

_ADR-0049 replaces the half-slot size. When the sibling subtree is empty, the parent Couple now stands directly over the Couple of the child._

_ADR-0050 replaces this rule. The real shape of each pyramid now sets the shift, also when one side is small but not empty._

## Considered options

- **Depth for each subtree** (set the shift from the filled depth of this branch, not from the maximum of the chart). Rejected: a deep but uneven line really _is_ that deep. So the depth of the subtree is equal to the global maximum, and the shift is the same. It does not change the reproduced case at all. A prototype gave exactly the same bytes as the current behaviour in the case with an empty maternal side.
- **Filled extent, or a unified shift** (calculate the size from the real width of the subtree, so sparse lines stay in and full trees spread out). Rejected: the width measure was too large, and ancestor columns overlapped on real charts. A fix for the overlap needs more tuning than this bug is worth.
- **Collapse for an empty sibling** (chosen). It is binary. It applies only when a sibling subtree is fully empty. For balanced ancestry it does nothing, so it cannot break the common case. It is the fix with the lowest risk for the reported problem.

## Consequences

- The shift now depends on one more bit for each Couple: whether the spouse here has known ancestry (`hasKnownAncestry`). The bit goes as `siblingEmpty` through `buildAncestorStack` and `buildAncestorPersonAtParentRow`.
- Balanced ancestry does not change. When both sides are filled, `siblingEmpty` is always false, and the size from ADR-0001 applies exactly. A test confirms that a balanced chart keeps the full directional shift.
- The collapse is **binary**. The collapsed size is always a half slot, whatever the depth of the filled side. The lone pyramid is directly over its bloodline child. A sibling with a small _but not empty_ ancestry still gets the full shift from ADR-0001. That fan is too wide, but it stays open, because its effect is smaller than the case with an empty sibling.
