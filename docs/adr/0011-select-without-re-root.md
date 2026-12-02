# Select a person without rebuilding the chart

Before, a click on a card made its person **Root**. A **Relayout** built the **Hourglass chart** again around that person, and the details dock followed. A person who went through a household opened the sources of each sibling to compare a scan with the others. Each click moved the chart, so the household under comparison slid away each time.

Now the person that the chart is built around and the person that the dock shows are separate. The **Selected person** is the person that the dock shows.

- **A click selects.** The card gets a ring, the dock shows the person, and the chart stays as it is. Before, a selection opened the dock, and a click on the selected card showed or hid the dock. Since ADR-0036, only the header and the rail of the dock do that.
- **The chart shows all of the selected card.** If the card is cut off at an edge or is off the screen, the chart moves just enough to bring it inside the fit margin. When the dock opens over the card, the chart moves together with the slide of the dock (ADR-0036). A card that is already in view does not move. So the view under comparison stays. When the chart draws a person more than one time, it shows the card with the shortest travel. A click shows the clicked card.
- **The right-click menu of a card makes Root.** Its one item, Build tree from here, is below the name of the person. It also selects the person, so the dock and the chart agree again. The card of Root opens no menu. On a row of the Family list in the dock, a double-click does the same. The chart can fail to draw the people of that list.
- **Search selects,** as a choice in the dock does. When the chart draws the person, it moves the person into view and keeps the chart under comparison. Any other person becomes Root. Build tree from here on the card of a person builds the chart again around that person.
- **The choices of the dock select.** A click on a row in the Family list, or on a person in the list of the Scan viewer, selects that person.
- **The selection of a person that the chart does not draw makes that person Root.** Otherwise nothing in the chart would mark the person. The chart also has nothing about the person to compare with, so a rebuild loses little. A person that the chart draws but that is panned off the screen gets the selection and moves into view. The chart does not build again around that person.
- **The Scan viewer belongs to the Selected person.** The selection of another person closes it, unless it continues with a citation of that person. That is a citation chosen in the viewer itself, or a Citation that a list goes to, as a Change does. When a list goes to one, the viewer stays as it is until the Links of the person are in. Then it turns to the citation. So a walk through the Changes in one Volume only turns its Images.
- **The URL keeps the selection** as `sel=` when the selection is not Root (ADR-0004). A selection replaces the current history entry. Only a change of Root pushes an entry. So Back goes through charts, not through each card that the person looked at.

## Considered options

- **Select a person that the chart does not draw, without a move of the chart,** and say "Not in the chart" in the dock. Rejected: it is a dead end, and the person must use Build tree from here each time.
- **A Center button in the dock** for a Selected person who is not Root. Rejected: it is a permanent band of controls over the panel, for what the menu of the card already does.
- **A click still makes Root, and only the dock selects.** Rejected: the chart and the Family list would then work differently. The chart would still move on each click on a card.
- **Leave a selected card where it is,** also off the screen or cut off, so the chart never moves on a selection. Rejected: a choice in the Family list then marks a card that nobody can see. A card clicked at an edge stays half hidden while the person reads its details.
- **A double-click on a card makes Root.** Rejected: its first click is a normal click, so it selects first. That opens the dock and moves the card into view. Then the Relayout starts from the middle of that move. If the second click undoes the move, the selection still shows. To prevent the selection, each click would need a delay.
- **Select on a click after the double-click delay.** Rejected: each selection would come late by the double-click interval.

## Consequences

- On the Family list, the click that starts a double-click selects first. It writes the selection into the current history entry. So Back from the new chart goes to the old chart, with the double-clicked person selected.
- A Ctrl-click, which is the right-click on a Mac, opens the menu of a card. It does not select, and it does not start a pan.
- Only the selected card has a mark. It is the ring that the Root card had before. Root needs no mark of its own. The layout places Root, and each way to make someone Root also selects that person. Two marks on different cards, or two marks on one card, are not clear.
- The ring has its own colour token, `--selected-card`. The old Root ring shared `--focus-ring`. Keyboard focus rings define that token again after Tab, so the old ring lost its outline then.
