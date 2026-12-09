# Sukulinja

A desktop genealogy viewer. It draws an **Hourglass chart** around a chosen person. Ancestors fan up and descendants fan down. This document defines the domain language of the tree-view layout.

## Language

**Hourglass chart**:
The full layout: a **Root**, with ancestors in rows above and descendants in rows below. The name is historical. Fans of many spouses and lateral relatives can make any row wider.
_Avoid_: Bowtie chart, kinship chart, pedigree chart.

**Root**:
The one person that the chart is built around. Root is the top of the layout tree. Ancestors expand up, and descendants expand down. When another person becomes Root, the chart re-roots. The right-click menu of a card calls this "Build tree from here".
_Avoid_: Focus (keyboard focus owns that word), proband, ego, center person.

**Selected person**:
The person that the details dock shows. The `sel=` of the URL holds this person.

- A click on a card, or on a relative in the Family list of the dock, selects that person. This does not cause a **Relayout**.
- Only the header and the rail of the dock open and close the dock (ADR-0036).
- "Build tree from here" in the right-click menu of a card makes the person **Root** too. A double-click on a relative in the Family list does the same.
- The selection of a person that the chart does not draw also makes that person Root (ADR-0011).

Root becomes the Selected person when it becomes Root. After that, the two can be different people.
_Avoid_: Active person, current person, focused person.

**Selected box**:
The box of the **Selected person** that the chart marks with a ring. It is the only card with a mark. The chart finds it by its **Box key**, so a person that the chart draws more than one time gets one mark.

- A click selects the box that the person clicked.
- A selection from the dock, from search, from a reload or from Back/Forward selects the copy in view. If no copy is in view, it selects the copy that the pan of the selection brings into view.
- A Generation **Relayout** keeps the Selected box. A Root Relayout moves it to the only box of Root.
- The URL does not hold it.

The arrow keys move the Selected box among the cards on the screen only. ↑ and ↓ go to the nearest card on the next row up or down. ← and → go along the row. When the keys stop, the Selected person follows. Enter makes the person of the box Root.

### Horizontal regions

**Root row**:
The horizontal row at the **Generation** of Root (Y = 0). It contains these people:

- Root;
- the full **Siblings** of Root, each with every marriage and the descendants below;
- the **Spouses** of Root, joined by **Ties**;
- the sibships of **Half-siblings** next to it.

_Avoid_: Center row, sibship row, generation row.

**Parent row**:
The row at depth 1, immediately above the Root row. It is the only row with full lateral context. The non-Primary spouses of the Father and the Mother (as **Couples**) and the **Aunts/Uncles** show here, next to the bloodline Father and Mother. The **Bloodline footprint** has its anchor at this row.
_Avoid_: Depth-1 row, parental row.

**Ancestor stack**:
The block of rows above the Parent row. It contains only the bloodline Ancestor pair at each depth (depth ≥ 2). It has no step-spouses, no **Aunts/Uncles** and no half-relatives: only the bloodline (ADR-0002). The **Generation limit** sets its height.
_Avoid_: Ascendancy, pedigree, ancestor tree (that term is a recursive unit).

**Descendant stack**:
The block of rows below the Root row. It contains the bloodline **Descendants** and each of their spouses (**Couples**), down to the **Generation limit**.
_Avoid_: Descendancy, descendant tree (that term is a recursive unit).

### Relatives

**Sibling**:
Another child in the same **Family**. The children of one Family are always full siblings. A child of another Family is a **Half-sibling**.

**Half-sibling**:
A person who has exactly one parent in common with **Root**. The chart draws a half-sibling on the row of Root. It hangs from the non-Primary **Child anchor** of the Couple of that parent, directly below the step-parent. The chart draws only the half-siblings of Root. It does not draw half-aunts or half-uncles. They are the children of step-families, and their place would be above the **Parent row**.

**Spouse**:
A partner in a **Family**. The chart draws a spouse as part of a **Couple**, joined by a **Tie**. It draws the spouse of Root, of a bloodline Ancestor, of a bloodline Descendant, or of a full **Sibling** of Root.

- For a Sibling, the chart draws each meaningful marriage and the descendants, down to the **Generation limit**, as for Root.
- For Root and for Descendants, the chart draws each meaningful marriage.
- For **Aunts/Uncles**, the chart draws no spouses, unless **Cousins** is on.

Many spouses fan out in the order of time. See **Primary spouse**.
_Avoid_: Partner (this codebase models only marriage).

**Aunt/Uncle**:
A full **Sibling** of the **Father** or the **Mother** of Root. The chart draws Aunts/Uncles next to the bloodline parent on the **Parent row**, in the sibship of the childhood family of the Father or the Mother. The chart does not draw the siblings of older bloodline ancestors, such as great-aunts and great-uncles.
_Avoid_: Ancestor (Aunts/Uncles are collateral relatives).

**Cousins**:
A choice in Settings. When it is on, each **Aunt/Uncle** shows each meaningful marriage and the kids. The kids are the cousins of Root. They stand on the **Root row**, with no spouse and no kids of their own. It is off unless the user turns it on.

**Ancestor**:
A blood ascendant of Root. Each Ancestor has two bloodline parents above. The chart recurses through them.

### Layout rules

**Husband-left convention**:
In each **Couple**, the husband is on the left and the wife is on the right. With many spouses, the shared partner is at one end: on the left for a husband, on the right for a wife. The marriages fan out in the order of time, and the **Primary spouse** is adjacent. There is one exception. On the **Parent row**, the non-Primary step-spouses (the **Step-fam fan**) are on the side of the bloodline parent, whatever their sex. So the convention can break there. The ends of the **Tie** follow the X order, not the roles of husband and wife.

**Primary spouse**:
When there are many spouses, the Primary spouse is adjacent to its partner. The other marriages fan out in the order of time. The rule that selects the Primary spouse depends on the context. For an **Ancestor**, it is the bloodline partner. For Root and for Descendants, it is the most recent marriage. It is only a role in the layout.

**Child anchor**:
The point where a **Drop** to the children starts.

- For the Primary marriage, or a **Couple** with one marriage: the middle of the **Tie**.
- For a non-Primary marriage: the bottom edge of the box of the parent that is not shared.
- For a lone parent: the bottom edge of the box of that parent. This includes a Primary marriage with an unknown spouse.

**Root pinning**:
The column of Root is at chart X = 0. When the ancestry is uneven, the ancestor pyramid moves left or right of Root. It does not center again. Propagation sets the position of each person above Root. Root is the only fixed point.

**Bloodline pyramid**:
Each parent **Drop** is fully vertical, never an L-shape. This applies to each sibship of children on the **Parent row** or above. On the Parent row, the sibship also includes the **Aunts/Uncles**. The Tie is to one side of the column of the bloodline child. The role of the child in its own Couple sets the direction. The parents of a husband fan to his left. The parents of a wife fan to her right. A **Stacked line** is the exception. The **Bar** of the children goes horizontally from the X of the Tie to the column of the bloodline child. The bar does the horizontal work, not the drop.

The parent Couple of Root, above the Root row, is a different case. Its Tie centers on the **Bar** of the sibship of Root. When Root has no Sibling, the parent Couple stacks instead (see **Stacked line**). So the parents, and the pyramids on them, move to the middle of the row. The Drop lands on the middle of the Bar. **Root pinning** still keeps the column of Root at chart X = 0. The parents move relative to Root.

The **Pyramid shape** sets the size of the shift (ADR-0050). Each parent Couple first takes its stacked place. When both the husband and the wife of a Couple have ancestors, the two sides never mix. The whole pyramid of the husband stays left of their Tie, and the whole pyramid of the wife stays right of it, on every row. Each side moves outward only as far as it needs. The two sides can come as near as the two cards of a Couple. This holds for every Couple at every level. So a full pedigree spreads as wide as it needs, and a narrow line on one side stays close to the Tie.

In each Couple, the distance between the spouses is one **Couple pitch**. This includes the parent Couple of Root. The extents of the subtrees grow outward, away from the chart center.

**Stacked line**:
A line of Couples with one shown child each stacks in the width of one Couple (ADR-0049). The Couple of the child stands directly under the Couple of the parents. A husband stands under his father, and a wife stands under her mother. The **Drop** still starts at the middle of the **Tie**, and the **Bar** bends to the **Leg** of the child. These Couples stack:

- an ancestor Couple, when its pyramid does not reach into the pyramid on the other side (see **Pyramid shape**);
- the parent Couple of Root when Root has no **Sibling**;
- a Couple of Root or of a **Descendant** with one shown child.

Only a child with a shown spouse stacks. A lone child with no shown spouse stays centred under the Tie. A lone parent stands over the child.

**Pyramid shape**:
The left and right reach of each row of the pyramid over a person, from the parent Couple up. The reach includes the half-gap padding of the boxes. The layout measures the shapes of the husband and the wife of a Couple. It moves each parent Couple outward until its whole pyramid is on its own side of the Tie (ADR-0050).

**Aunts/Uncles placement**:
On the **Parent row**, the **Aunts/Uncles** are in the sibship of the childhood family, with their bloodline sibling (the Father or the Mother). The bloodline sibling is at the _inner_ end of the sibship. The Father is in the rightmost slot of his sibship, and the Mother is in the leftmost slot of hers. The Aunts/Uncles fan out in the order of birth. They go past the space for the **Step-fam fan**. So the step-spouses and the **Half-siblings** of Root fit between the bloodline parent and the Aunts/Uncles. The position of the Tie of the grandparent Couple (see **Bloodline pyramid**) does not depend on the width of the sibship. The bar goes to the Aunt or Uncle farthest from the Tie.

**Bloodline footprint**:
The chart frame that holds the parent Couple of Root on the **Parent row**. It sets these things:

- the positions of the Father and the Mother on the chart X axis, centered on the middle of the sibship (see **Bloodline pyramid**);
- how far the rows of the bloodline go left and right.

This width covers the sibship of Root on the Root row and the boxes of the Father and the Mother on the Parent row. It does _not_ cover the Aunts/Uncles, which go past the footprint. The **Aunts/Uncles** and the **Step-fam fan** are past the outer edge on each side. So they must stay clear of the footprint.

**Step-fam fan**:
The chart draws the non-Primary marriages of a bloodline **Ancestor** only on the **Parent row**, for the Father and the Mother. Above the Parent row, an Ancestor shows only the bloodline Couple. The chart hides earlier and later marriages there.

On the Parent row, the non-Primary marriages of each parent fan out on the side of that parent. Those of the Father go past the left edge of the bloodline footprint. Those of the Mother go past the right edge. The time of the marriage, before or after the bloodline marriage, does not change this. On each side, the marriages nearest in time to the bloodline marriage are nearest to the parent. The marriages farther in time fan farther out. The distance in the parent Couple of Root stays at one **Couple pitch**.

### Structures

**Family**:
A nuclear unit: a husband (optional), a wife (optional), and zero or more children. A person is a child in one Family at most, and a spouse in zero or more Families.

**Sibship**:
The row of children of one **Family**. They are full **Siblings** of each other. The sibship is the horizontal layout unit between the parent **Tie** and **Drop** above and the **Leg** of each child below. The **Bar** goes across the row.

**Couple**:
A spouse pair, side by side, joined by a horizontal **Tie**. When only one partner is known, the Couple is one person without a Tie.

**Ancestor tree**:
The bloodline ancestry above a person. At depth 1, it includes the lateral context: Aunts/Uncles, step-spouses and the Half-siblings of Root. At depth ≥ 2, it includes only the bloodline pair. It recurses up through the bloodline only. The **Generation limit** sets its height.
_Avoid_: Ancestor branch (it is a tree), ancestor line.

**Descendant tree**:
A person, each spouse of the person (as Couples), and the Descendant tree of each child. The **Generation limit** sets its depth.

### Connectors

**Tie**:
The horizontal line between the husband and the wife in a **Couple**. It is a small distance above the bottom edge of the cards.

**Drop**:
The vertical line from the **Child anchor** down to the **Bar**. It is the top of the group of drop, bar and leg.

**Bar**:
The horizontal line across the sibship between two generations. With one child directly below the **Drop**, the Bar becomes a point.

**Leg**:
The short vertical line from the **Bar** to the top of the box of one sibling. Each sibling has one Leg.

**Sibship connector**:
The **Drop**, the **Bar** and the **Legs** of a sibship, drawn as one path.

- The chart draws the Drop only when it hangs from something that the chart draws: the box of a parent, or a Tie.
- Siblings with unknown parents keep only their Bar and Legs.
- A lone child with nothing to hang from gets no connector.
- At the end of the Bar, the path has a rounded corner if only one vertical line meets the Bar there. That line is an outer Leg, or a Drop at the end of the Bar (the bends of the **Bloodline pyramid**).
- T-junctions stay square.

The **Transition** moves the Sibship connector as one unit. It slides only while its parents and each of its children slide.

### Layout units

**Slot**:
The horizontal unit. Each person fills one slot. Adjacent slots share their gap padding, so the gap between two boxes is one full gap. Couples are one **Couple pitch** apart.

**Couple pitch**:
The distance between the two cards of a **Couple**. It is one box plus a couple gap. The couple gap is narrower than the normal gap, so a Couple looks like one unit. The Couple pitch is a little less than one **Slot**. Non-Primary spouses (other marriages and the **Step-fam fan**) keep the normal gap.

**Generation**:
The unit of vertical position: a horizontal row. The Root row is generation 0. The rows above are 1↑, 2↑, and so on. The rows below are 1↓, 2↓, and so on.

**Depth**:
The number of generations from the Root row at the current step of the recursion. It is always ≥ 0. The direction (↑ or ↓) is implicit.

**Generation limit**:
The maximum **Depth** that the chart draws in each direction. Past that limit, the sub-layout becomes one box. The viewer shows the label **Generations**. Its last choice, "5+", shows every generation.
_Avoid_: Levels.

## Rendering scope

- **Root row**: Root, the full **Siblings** (each with every marriage and the descendants below), the **Spouses** of Root, and the **Half-siblings** of Root (which hang from the step-family Couples on the Parent row).
- **Parent row**: the Father and the Mother, their non-Primary spouses (each as a **Couple**), and their full siblings (**Aunts/Uncles**).
- **Ancestor stack**: the bloodline Couple at each depth, without lateral relatives.
- **Descendant stack**: the bloodline **Descendants** and the spouses of each descendant.

The chart does **not** draw these people:

- the children of lateral relatives other than the Siblings of Root, unless **Cousins** is on;
- the spouses of **Aunts/Uncles**, unless **Cousins** is on;
- step-spouses or lateral siblings above the Parent row.

In short: the chart draws the bloodline of Root, up and down, the Siblings of Root with their descendants, and one ring of lateral context on the **Parent row**.

## Transition

The motion terms for the animation between two **Hourglass charts**. These terms are different from the static layout terms above. They name what moves, not what the chart draws.

**Relayout**:
A rebuild of the chart. A change of **Root** or of the **Generation limit** starts it. The set of boxes and edges changes, and the **Transition** animates the difference.
_Avoid_: rerender, redraw (those terms are for each frame, not for each rebuild).

**Transition**:
The animated change from the previous chart to the next chart across a **Relayout**. It has three phases: **Leave**, **Move** and **Enter**. The **Schedule** sets their timing: first out, then move, then in, with overlaps.
_Avoid_: animation (too general; use it for the tween of one element).

**Move**:
The phase that animates the boxes and edges that **Pairing** carries across the two charts. They go from their old position to their new position (FLIP).

- The phase measures in screen space. The **Pin** keeps **Root** fixed while everything else moves around it.
- A line slides only when each box that it connects slides. For a Tie, these are the spouses. For a **Sibship connector**, these are the parents and all the children. So the lines stay joined to their cards all the time.
- The phase builds the path of a line again from the moving points in each frame. So rounded corners stay round.
- While a Move runs, the sliding elements paint behind the cards that do not move.
- A Back/Forward step can restore a different zoom. Then the Move also changes the size of each card from the old scale to the new scale. It scales the card about its center, so the slide still lands correctly.
- Edges are points and need no scaling. The **Leave** ghosts scale in the same way, so they fade at their old size.

**Enter**:
The phase that fades in the boxes and edges of the next chart that do not Move. These are new to the chart, extra copies of a repeated person, or the arriving half of a **Jump**.

**Leave**:
The phase that fades out the boxes and edges of the previous chart that do not Move. They fade out as **Ghosts**. A Ghost is a copy that stays after the data changes, because the **Relayout** deletes the live elements.

**Pairing**:
The rule that matches the box and edge instances of the previous chart to those of the next chart. It matches one to one within a match key. On a Generation Relayout, the key is the **Box key**. On a Root Relayout, the key is the personId or the base key. The nearest instance on the screen matches first. A person can have more boxes in one chart than in the other. Then the boxes that can pair do so, and the extra boxes enter or leave. Each box and edge goes into exactly one phase (ADR-0008).

**Jump**:
A paired box whose slide would go through another card. It does not Move. It leaves as a Ghost and enters again at its new position. The lines that connect it do the same: its **Tie**, and the **Sibship connector** that it belongs to or hangs from. When two slides conflict, the box that travels farther jumps. Usually these are **Aunts/Uncles** that change sides of their bloodline sibling when **Root** moves between generations.
_Avoid_: cross-fade (that term names the look, not the rule).

**Pin**:
The Pin keeps **Root** at a fixed screen pixel across a **Relayout**. So the **Move** is coherent, and Back/Forward restores the view (ADR-0004). The viewport owns the Pin, not the Transition. A **Nudge** can move the pinned result when the new chart does not fit.
_Avoid_: anchor, lock.

**Nudge**:
A corrective pan on top of the **Pin** after a Root **Relayout**. It also applies on top of the centered Root when a dataset opens for the first time.

- On an axis where the full chart fits the canvas, the Nudge centers the chart if an edge clips.
- On an axis where the chart is too large, the Nudge centers the **Comfort region** if it clips. Then it pulls the chart so that its edge does not leave empty canvas on one side while the other side clips.
- On an axis where nothing clips and there is no gap, the Nudge is zero. Then the Pin stays as it is.

The Nudge never changes the zoom. A pan that the URL restores has priority over it (ADR-0010). The **Move** of the remaining boxes carries the Nudge, so the view travels with the slide and does not jump.
_Avoid_: recenter, auto-pan, scroll.

**Comfort region**:
The rectangle that a **Nudge** tries to keep on the screen. It is the **Root row** and the **Parent row**, or only the Root row when Root has no parents. The canvas margin pads it. When it is too large for an axis, the Nudge centers the column of Root on that axis, and the ends of the region clip. But first, the Nudge pulls the **Core** back inside the margins if the Core fits.

**Core**:
The part of the **Comfort region** that a **Nudge** protects when the region is too wide. It is Root, the **Spouses** of Root and each **Descendant** below. If that is too wide, it is only Root and the Spouses. The Siblings and the **Parent row** clip instead.

**Box key**:
The stable identity of one box instance. It is the path of node ids from the chart root down to the box (for example, `p242/f68/…/p686`). It is unique also under pedigree collapse, where the chart draws one person as many boxes. It stays the same across a **Generation limit** **Relayout**. Edges carry the key with the path prefix, and also a **base key**. The base key is the bare key within the family. Both copies of a collapsed **Family** share it.
_Avoid_: id (it can mean the personId).

**Schedule**:
The policy that gives each **Transition** phase its timing. Each fade of **Leave** and **Enter**, and the slide of **Move**, gets a delay, a duration and an easing. The Schedule is _when_ the Transition happens. The **Planner** is _what_ happens. The two stay separate (ADR-0006).

- The order is Leave, then Move, then Enter, with overlaps.
- The distance of the farthest remaining box sets the scale. The **Move** gets longer with the distance, between a minimum and a maximum. So a long slide moves smoothly and does not jump.
- The delay of the **Enter** fade covers the full **Move**. So new boxes show only after the slide lands.

_Avoid_: timeline (an implementation detail).

## Flagged ambiguities

- **"Tree"** has two meanings. It names recursive data structures (**Ancestor tree** and **Descendant tree**). It also names chart regions (**Ancestor stack** and **Descendant stack**). Use the adjective to show which.
- A **Family** is one record. But for a given person, it has two roles. It is the family where the person is a child, or one of the families where the person is a spouse. These are roles, not different kinds.
- **Depth** is a count from the Root row in the recursion. **Parent row**, **Ancestor stack** and **Descendant stack** name regions in space. The Parent row is at depth 1. The Ancestor stack starts at depth 2.
- **"Move"** is the **Transition** phase for boxes that stay. It is not the file `move.ts`, and it is not a general verb. **"Transition"** is the animation of the full chart across a **Relayout**. It is not a CSS `transition`.
