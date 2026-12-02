# A Citation supports Facts

_ADR-0033 amends this ADR: the support at creation goes. The filled dates and place of an Entry decide it._

Each Citation in ylonen is on its person. No Citation says which Facts of the tree it is evidence for. Since ADR-0021, the person edits the Facts in the app. So a Fact should show what it rests on, and sources that disagree should show side by side. The earlier plan (`.scratch/citation-practices/fact-citations.md`, option A) moved a Citation made in the app _onto_ the Fact that its Entry is about. Heikki (2026-11-13) agreed to follow the end model instead.

So a Citation and what it supports are two things.

- **A Citation stays on its person** (or family): _this person is in this Entry, in this Role_. Each reader of the Citations of a person does not change: _Sources_, the People of the Scan viewer, Mark, Discard, the counts of Church books and delete.
- **Support is a separate row**, `fact_citations(fact_id, citation_id)`: _this Citation supports this Fact_. One Citation can support many Facts. For example, a rippikirja line gives the birth, the residence and the marriage. One Fact can rest on many Citations.
- **A Citation supports only the Facts of its owner.** These are the Facts of its person and of the families where that person is a spouse. A family Citation supports the Facts of its family. When a spouse leaves the family, the support of its Facts by the Citations of that spouse goes too. The deletion of a Fact or a Citation deletes its support.
- **Nothing writes a Citation on a Fact now.** Schema 5 moves each such Citation to the owner of the Fact, after the other Citations of the owner, with a support row. A Citation can be identical to a Citation that its owner already has: the same source, page, text, date, Event, Role and quality, and nothing that only it holds. Then it becomes the support of that Citation instead. Schema 11 drops `scope_type = 'fact'` from the CHECK. With it goes any Citation left on a Fact that is gone. Nothing showed or exported such a Citation.
- **GEDCOM repeats it.** GEDCOM has no support record. It writes the `SOUR` again under each Fact that it supports.
  - The export writes each Citation under its owner, as now. Under each Fact that it supports, it writes a copy: the source, `PAGE`, `DATA`, `EVEN`/`ROLE`, `QUAY`, and its Image with the Box (`OBJE` + `CROP`). Other programs repeat a full citation in the same way. The copy leaves out its notes, its media and the rest of its Annotation.
  - The import folds the `SOUR` of a Fact back into support from the identical `SOUR` of its owner, as written. The comparison ignores the image, because another program can drop it. A `SOUR` with no twin becomes a Citation of the owner and supports the Fact, as the migration does.
  - Other programs read normal GEDCOM.
- **A Citation made in the Scan viewer supports the Fact that its Entry clearly records.** For the child of a baptism, that is the one Christening, or else the one Birth. For a spouse of a marriage, it is the one marriage. In all other cases, the Citation supports nothing until the person chooses in _Sources_. Such cases are a parent, a godparent, a household line, or two such Facts.
- **Each added or removed support is a Change** on the Citation. It names the Fact as it was.

## Considered options

- **Move the Citation onto the Fact** (option A). Rejected: one Entry supports many Facts. Each query of the Citations of a person would have to go up from the Fact.
- **A copy of the Citation under each Fact** (option B, the shape of GEDCOM). Rejected: Mark, Discard, delete and the lists would have to group the copies into one again.
- **The Entry table first** (`.scratch/citation-practices/entries.md`). Deferred: it rewrites `citations/myheritage/`, which goes after each reference has a Mark (ADR-0021). When it comes, a Citation becomes the reference of a person to an Entry. Support stays as it is. It goes through the Citation of the person, because one baptism supports the birth of the child but only the residence of the father.

## Consequences

- Schema 5: datasets migrate when they open.
- `CitationRow.supports` lists the ids of the Facts that a Citation supports. The panel finds the sources of a Fact from the Citations of its person.
- `facts.remove` no longer moves Citations. Their support goes with the Fact.
