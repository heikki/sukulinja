# A Photo has a date and a place on one Timeline

Heikki wants to give a Photo a date, exact or estimated, and to see the Photos in time order. He also wants to move a Photo by a drag, with no date made up for it. Before this, the Photos view showed the Photos with no people first, and the others in the order of the import. A person listed their Photos in link order.

GEDCOM 7 has no DATE or PLAC in the OBJE record. Its way for such a need is a relocated standard structure: an extension tag that the header binds to the URI of the standard structure. The specification shows this with `_DATE` for g7:DATE. MyHeritage already writes `_DATE` and `_PLACE` in an OBJE record. In the real data (2026-12-07), 11 of 279 photos had a `_DATE`, and 10 had a `_PLACE`.

Heikki decided (2026-12-07):

- **A Photo has a date and a place.** The date is a GEDCOM date, as on a Fact, so it can be exact, about a year, or a range. The person types it as on a Fact, for example "3.3.1937", "n. 1937" or "1935–1940". The place is one line of text.
- **One Timeline holds each Photo of the dataset.** The Timeline is an order. The Photos view shows it, and the list of a person shows it with the Photos of that person only.
- **A dated Photo always has a place on the Timeline that its date allows.** It does not come before a Photo with an earlier date, or after a Photo with a later date. A Photo with no date can be at any place.
- **A drag moves a Photo on the Timeline.** The drop puts it before the Photo under the pointer, or after it on its right half. A place that the date does not allow refuses the drop. The drag works in the Photos view and in the list of a person, but not in the Choose mode, where a drag chooses Photos.
- **A new date keeps the Photo where it is, if the date allows that.** Else the Photo goes to the nearest place that the date allows.
- **A new Photo goes last on the Timeline.** Schema 23 gives the Photos the order of their ids.
- **All details of a Photo are in one form.** _Details…_ in the menu of one Photo changes its title, date, place, Origin and description. _Title…_ and the _Origin…_ of one Photo are gone. _Origin…_ stays for more than one chosen Photo.
- **The export writes standard GEDCOM only.** The date is a `_DATE` and the place a `_PLAC` in the OBJE record. The header binds them in `HEAD.SCHMA` to `https://gedcom.io/terms/v7/DATE` and `https://gedcom.io/terms/v7/PLAC`, and only when the file uses them. The order of the OBJE links of a holder follows the Timeline, but the first link stays first, because it gives the portrait.
- **The import makes a Timeline from the links and the dates.** It reads `_DATE` and `_PLAC`, and MyHeritage `_PLACE` as `_PLAC`. Each holder with more than two links gives a sequence of Photos, and the Photos with no link give one sequence. The import merges these sequences, and then puts the dated Photos in the order of their dates. So the Timeline after an export and an import can differ from the first one.
- **The sync brings the date, the place and the order of the Timeline.**

## Considered options

- **An own `_TIMELINE` tag in the export.** Rejected: Heikki wants standard data only in the file. Other programs would not understand the tag.
- **One order for each person.** Rejected: Heikki chose one Timeline. A Photo then has the same place in each list.
- **A drag gives the Photo a made-up date.** Rejected: a made-up date would look like a real one in other programs.
- **`SOUR.DATA.DATE` for the date.** Rejected: it is the date of the source data, not of the picture.

## Consequences

- `media.date_text`, `media.place` and `media.timeline` are new.
- `PhotoRow` has `date` and `place`. `describePhoto` sets the title, description, date and place. `movePhoto` is new.
- A change of the date or the place is a Change on the Photo, as for its title. A move on the Timeline is no Change.
- The list of a person no longer shows the Photos in link order. The portrait is still the first Photo in link order.
- Each MyHeritage photo from 2017 with no title has the date "29 NOV 2017". This is likely the date of the upload. The app keeps it.
