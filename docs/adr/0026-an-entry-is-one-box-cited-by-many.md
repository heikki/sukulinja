Status: accepted (2026-11-14)

# An Entry is one Box, cited by everyone it names

Condensed 2026-12-03. ADR-0033, ADR-0037 and ADR-0040 changed parts of it, and the text says what holds now.

A baptism names the child, the parents and the godparents. Before, the app kept no **Entry** of its own. The Citation of each person held the Image, the Box and the text. _New citation for…_ in the Scan viewer made each person draw the entry again, and choose its Role from a row of buttons. Heikki (2026-11-13) found this wrong: one entry should be one Box.

- **An Entry has its own row**, `entries`. The row holds the source of the Volume, the Volume, the Image and its file id, the **Box**, the kind and its **Event**, its own dates, place and page (ADR-0033, ADR-0039), and its **Transcription**. There is one row, however many Citations cite it.
- **A Citation of an Entry is the reference of a person to it:** `citations.entry_id`. It holds what belongs to the person: the **Role**, quality, notes and the sort order. Its `source_id`, `page`, `event`, `text` and `link_*` stay empty. When the app reads it, it fills them from the Entry. So a `CitationRow` reads the same for each Citation.
- **Only the Citations of an Image that the app made cite an Entry.** These are the Citations made in the Scan viewer and the converted references (ADR-0016). A Church-book reference keeps its `link_*` columns while it waits at a Match or an estimate. Its Conversion is always at the entry, and makes an Entry (ADR-0040).
- **One change to the Entry applies to all of them.** This is a move of its Box, a new Transcription, or a switch to a new filming. When the person removes a person, the app removes the Citation of that person, with its support. When the person removes the last person, the app removes the Entry. _Delete entry_ removes all of them.
- **The person edits an Entry as a whole, all or nothing.** The edit covers its Box, its Transcription, its dates and place, and each named person with a Role, in one step.
  - The app checks the Entry as it would be after the edit. The Roles must fit its kind. Nobody can be named two times. No named person can have another Citation that links its Image. Its Box must be citable there (`imageToCite`, ADR-0040).
  - If the app refuses one part, it refuses all of it. It also refuses an Entry that names nobody. _Delete entry_ is the way to remove one.
  - These are also edits of the Entry: a new Transcription from _Sources_, a new named person from the menu of its Box, and the deletion of the Citation of a person from _Sources_.
- **The kind and the owner stay as saved** (ADR-0037). A change of either saves a new Entry. Any other changed Role keeps the Citation of the person, with its quality and notes.
- **A move of the Box of an Entry is not a Conversion.** A Conversion places a Church-book reference, and no reference cites an Entry.
- **Support stays on the Citation** (ADR-0022). It follows the ticks of the Entry pane (ADR-0033), and covers only the Facts of the owner (ADR-0037).
- **The creation of an Entry names each person in it at one time.** The person draws the Box one time. Next to it, the person chooses the people by Role. The app offers the parents of the child from the tree. The menu of its Box adds a person to an Entry later.
- **Each Citation made, removed or moved is a Change** on it. A moved Box or a new Transcription is one Change on each of its Citations. A changed Role is one Change on the Citation of that person.
- **GEDCOM stays as it is** (lumping). The Volume is the source. The app writes each Citation of an Entry in full under its person, with `PAGE`, `DATA`/`TEXT`, `EVEN`, `ROLE`, `OBJE` + `CROP`. The import makes one Entry from the Citations with the same source, Image file, `CROP`, `EVEN` and text (ADR-0038). Other programs read normal GEDCOM, and the round trip (ADR-0013) gives back the same Entries.

## Considered options

- **Wait for the references to be converted first.** Rejected: the person would draw each Citation made now again, while the references wait.
- **Each reference in an Entry, now.** Rejected: Match, Discard and the vision pass would move onto Entries. A reference joins an Entry only when it is converted.
- **Each Entry as a separate GEDCOM `SOUR` record** (splitting), with its Transcription as the `TEXT` of the source, and Citations only as pointers. Not now: other programs would list thousands of sources, and GEDCOM 7.1 can bring a citation record (FamilySearch/GEDCOM #348). The export can change later without a change to the model.
- **Only clearer Role buttons.** Rejected: the person would still draw the Box one time for each person.
- **Edit an Entry part by part**, each part with a request. Rejected: when the app refuses one part, the Entry stays half edited.
- **A changed Role as the removal of its Citation and a new Citation.** Rejected: the quality and notes of the person would go with it.

## Consequences

- `annotations.ts` stays the only place that knows where the app stores an Annotation. It reads a Citation of an Entry through the join.
- One `citations/entries/` module makes, edits and removes an Entry with its Citations, each in one transaction, and writes their Changes. The Scan viewer saves an edited Entry in one request, by its Entry id.
- _Place entry_ saves the Conversion and the Entry pane in one request (`placeEntry`, 2026-12-03). The server checks the pane before the Conversion, on the Entry as the Conversion will leave it. This is a new Entry, or the Entry that the record joins with that Entry's people. So a refusal saves nothing. The pane gives the Event and the Roles of the new Entry. The pane is the first save of a new Entry, so it can make the couple of a marriage a family, as _New entry_ does. Before, the Scan viewer sent a Conversion and then an edit, and a refused edit left the Conversion saved.
- The Scan viewer shows one Box for each Entry. Its bottom bar holds only the paging, and Cancel and Save while a Box is pending.

## History

- The first migration (schema 7) made one Entry from the Citations of the app of an Image with the same source, Image file and Event, where their Boxes mostly overlapped (60 %). An earlier try (schema 6) merged only identical Boxes and words, which kept the Citations of a baptism apart.
- The plan was to drop the `link_*` columns, `link_by = 'vision'` and `rejections` when `citations/myheritage/` went. ADR-0030 keeps the folder. The `rejections` table went in schema 10.
- At first, an Entry took its Event from its Book, and a changed Role added the support that it clearly gave. ADR-0033 moved the kind into the Entry pane, and support to its ticks.
