Status: accepted (2026-11-14)

# An Entry is one Box, cited by everyone it names

_ADR-0030 amends this ADR: the `rejections` table is gone (schema 10)._

_ADR-0033 amends this ADR: an Entry keeps its own dates and place. The person chooses its kind in its Entry pane. Its Book does not set it._

_ADR-0037 amends this ADR: the Role of the owner and the kind of the Entry stay as saved. A change to them saves a new Entry._

A baptism names the child, the parents and the godparents. But the app keeps no **Entry** of its own. The Citation of each person holds the Image, the Box and the text. A Mark writes the same Box into each citation of the record. _New citation for…_ in the Scan viewer makes each person draw the entry again, and choose its Role from a row of buttons in the bottom bar. Heikki (2026-11-13) found both wrong: one entry should be one Box. This is the plan of `.scratch/citation-practices/entries.md`, now only for the Citations of the app, with the GEDCOM findings of `.scratch/citation-practices/citation-reuse.md`.

- **An Entry has its own row**, `entries`. The row holds the source of the Volume, the Volume, the Image and its file id, the **Box**, the **Event** that its Book records, and its **Transcription**. There is one row, however many Citations cite it.
- **A Citation of an Entry is the reference of a person to it:** `citations.entry_id`. It holds what belongs to the person: the **Role**, quality, date, notes, the original page and the sort order. Its `source_id`, `page`, `event`, `text` and `link_*` stay empty. When the app reads it, it fills them from the Entry. So a `CitationRow` reads as it does now.
- **Only the Citations of an Image that the app made cite an Entry.** These are the Citations made in the Scan viewer and those converted from a reference (ADR-0016). A Church-book reference keeps its `link_*` columns as now, until `citations/myheritage/` goes. This applies when it has a Mark at the Image or the Volume, a Match or an estimate. So nothing that the folder writes changes. Its Conversion makes one Entry for each citation of the record. Its Record pins read converted Citations through the Entry.
- **One change to the Entry applies to all of them.** This is a move of its Box, a new Transcription, or a switch to a new filming. When the person removes a person, the app removes the Citation of that person, with its support. When the person removes the last person, the app removes the Entry. _Delete entry_ removes all of them.
- **The person edits an Entry as a whole, all or nothing.** The edit covers its Box, its Transcription, and each named person with a Role, in one step.
  - The app checks the Entry as it would be after the edit. The Roles must fit its Book. Nobody can be named two times. No named person can have another Citation that links its Image. Its Box must be citable there.
  - If the app refuses one part, it refuses all of it. It also refuses an Entry that names nobody. _Delete entry_ is the way to remove one.
  - These are also edits of the Entry: a new Transcription from _Sources_, a new named person from the menu of its Box, and the deletion of the Citation of a person from _Sources_.
- **A move of the Box of an Entry is not a Mark.** A Mark places a Church-book reference, and no reference cites an Entry.
- **A changed Role keeps the Citation of the person**, with its quality, notes and support. The app adds the support that the new Role clearly gives, and removes no support.
- **Support stays on the Citation** (ADR-0022). A baptism supports the Christening of the child, or else the Birth, and never Facts of the parents. `entryFact` reads the Event from the Entry and the Role from the Citation.
- **The creation of an Entry names each person in it at one time.** The person draws the Box one time. Next to it, the person chooses the people by Role. The app offers the parents of the child from the tree. The menu of its Box adds a person to an Entry later.
- **Each Citation made, removed or moved is a Change** on it, as now. A moved Box or a new Transcription is one Change on each of its Citations. A changed Role is one Change on the Citation of that person.
- **GEDCOM stays as it is** (lumping). The Volume is the source. The app writes each Citation of an Entry in full under its person, with `PAGE`, `DATA`/`TEXT`, `EVEN`, `ROLE`, `OBJE` + `CROP`. The import makes one Entry from the Citations of the app with the same source, Image file, `CROP`, `EVEN` and text. Other programs read normal GEDCOM, and the round trip (ADR-0013) gives back the same Entries.
- **The migration** makes one Entry from the Citations of the app of an Image with the same source, Image file and Event, when their Boxes mostly overlap (60 %). It takes those with a Mark by hand or a conversion. It never takes a Match that nobody confirmed, because the vision pass made its Box. The first Citation keeps its Box and words. A Citation with different words keeps its own words, because a converted reference names its person in them (schema 7). No action merges Entries later. Instead, the person deletes one and adds its person to the other.

## Considered options

- **Wait until `citations/myheritage/` goes**, as `entries.md` recommended. Rejected: the person would draw each Citation made now again, while the references get their Marks. When the references stay out of Entries, the folder stays as it is.
- **Each reference in an Entry, now.** Rejected: Mark, Match, Discard and the vision pass would move onto Entries, in code that will go.
- **Each Entry as a separate GEDCOM `SOUR` record** (splitting), with its Transcription as the `TEXT` of the source, and Citations only as pointers. Not now: other programs would list thousands of sources, and GEDCOM 7.1 can bring a citation record (FamilySearch/GEDCOM #348). The export can change later without a change to the model.
- **Merge only identical Boxes and words** (schema 6). Dropped: converted references name their person in their words, so the Citations of a baptism stayed apart. Two adjacent entries overlap much less than 60 %.
- **Only clearer Role buttons.** Rejected: the person would still draw the Box one time for each person.
- **Edit an Entry part by part:** a Mark of one of its Citations to move the Box, then its words, then each person named or removed, each with a request. Rejected: when the app refuses one part, the Entry stays half edited.
- **A changed Role as the removal of its Citation and a new Citation.** Rejected: the quality, notes and support of the person would go with it.

## Consequences

- A schema change: datasets migrate when they open (ADR-0018).
- `annotations.ts` stays the only place that knows where the app stores an Annotation. It reads a Citation of an Entry through the join.
- One `citations/entries/` module makes, edits and removes an Entry with its Citations, each in one transaction, and writes their Changes. The Scan viewer saves an edited Entry in one request, by its Entry id.
- The Scan viewer shows one Box for each Entry. Its bottom bar holds only the paging, and Cancel and Save while a Box is pending.
- When `citations/myheritage/` goes, the `link_*` columns, `link_by = 'vision'` and `rejections` go in one schema change, as ADR-0016 says. Then the Entry is the only place that keeps a Box.
