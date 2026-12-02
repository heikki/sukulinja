# Only the dock opens and closes itself

Before, a selection opened the details dock. This was true for each way to select: a click on a card, a new Root, search, a choice in the dock, or a Reminder or Change chosen in the corner lists. A click on the selected card, or Space, showed or hid the dock (ADR-0011). Heikki (2026-11-25) found that Space typed into the name form in the header of the dock closed the dock. He asked that the dock open and close only from its own header and rail. A dock that slid in and out by itself was too much movement.

- **Only the header and the rail of the dock open and close it.** Each way to select shows the person in the dock as it is, open or closed. A click on the selected card does nothing more, and Space does nothing on the chart.
- **The header holds a button. It is not a button itself.** A click anywhere on it still closes the dock. Its chevron is the button that the keyboard reaches. A field in a button presses the button with each Space typed into it. That is why the name form in the header closed the dock.
- **The dock opens as the person left it.** A cookie keeps its open or closed state, next to its width. So when the app starts or the person enters a dataset, the dock is as it was.
- **Its sections open as the person left them, and none at first.** A cookie keeps Facts, Family, Photos and Sources open or closed (Heikki, 2026-11-25). Before, Sources was open at first. When the Scan viewer turns to a source, it scrolls Sources to it only if Sources is open. A source chosen under a Fact still opens Sources, because only there does its record show.
- **The Scan viewer and the Photo viewer open as the person left them,** for each dataset. So the app comes back as it was when it closed (Heikki, 2026-11-25).
  - A cookie for each dataset keeps what the viewer was on: the source of the Selected person that it showed, or the Image when the person moved off the Link of the source or opened an Image alone, or the Photo.
  - It also keeps the Selected person at that time.
  - When the person enters the dataset with that person selected, the viewer goes there as a Change does. With someone else selected, for example from a link, the app forgets it. It also forgets it when both viewers close or when the dataset is deleted.
  - The app does not keep what is pending in a viewer.
- **The chart keeps a card that becomes selected clear of the dock as the dock is now,** not as it will be after it opens. When the dock opens, the ringed card moves clear of it together with its slide, if the dock would cover it.

## Considered options

- **Continue to open the dock on a selection, and only stop Space in fields.** Rejected: Heikki asked that only the dock itself open and close it.

## Consequences

- With the dock closed, a selection only puts a ring on the card and names the person on the rail. When the person chooses a Change or a Reminder about a person, the app does not show it until the dock opens.
