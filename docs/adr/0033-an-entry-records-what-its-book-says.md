Status: accepted (2026-11-17)

# An Entry records what its book says

_ADR-0037 amends this ADR: the person chooses the kind one time. The Citation of an Entry supports only the Facts of its owner._

Until now, a tree came from MyHeritage with its Facts, and the app tied its Citations to them (ADR-0016, ADR-0022). An **Entry** (ADR-0026) holds only its Box, Event, Transcription and the people that it names. The person adds the Birth and the Christening of the child separately, in _Facts_. Heikki (2026-11-17) wants to start a new tree in the app the other way round. The research starts in the church books. The person finds an Entry, and builds the tree from what it says. GEDCOM X and Gramps keep these apart as evidence and conclusion (`.scratch/citation-practices/citation-reuse.md`).

- **An Entry keeps its own dates and place**, as its book writes them. This is the evidence. A Fact is the conclusion of the tree.
  - A baptism has _Born_ and _Baptised_. A marriage has _Married_. A burial has _Died_ and _Buried_. Each has its place.
  - A household line in a rippikirja or lastenkirja has its place. Its date is the years of the Volume.
  - The place is one text, as the book writes it ("Esimerkkilä 2"). Books seldom give a village and a farm separately (Heikki, 2026-11-17).
  - A Fact gets the place with the parish of the archive of the Volume and Suomi after it.
  - Age, cause of death and the rest stay in the Transcription.
- **The person chooses the kind of the Entry in its Entry pane:** baptism, marriage, burial or household line. A Volume can hold many Registers, and its name does not say so. So the Book gives only the first guess: the kind of the Entry before it in the Volume, or else the kind of the Book. The kind gives the Event (`CHR`, `MARR`, `BURI`, `RESI`) and the Roles.
- **The app offers the tree what the Entry says, and never forces it** (Heikki, 2026-11-17: the addition or change of a Fact is never required).
  - Below its fields, the Entry pane lists what the Entry would do to the tree, each line with its own tick box.
  - _Add Birth 3.3.1761_ shows where there is no Birth. _Use as source: Christening 5.3.1761_ shows where a Fact agrees. _Change Birth 1762 → 3.3.1761_ shows where a Fact is different or says less.
  - Additions and support start ticked. Changes start unticked.
  - The app saves the Entry with its dates, whatever is ticked. The Entry does not support a Fact that stays as it was. So the difference shows in the tree-quality check "a source and its Fact agree".
  - The tree never gets two Births side by side.
  - The app calculates the list again each time. So _Edit_ later offers what the person left unticked.
- **One Residence for each household line.** It goes over the years of the Volume (`BET 1790 AND 1796`, which the app shows as "1790–1796") at the place of the line. The same place in the next rippikirja is a new Residence. The app does not make the old Residence longer. The Entry supports a Residence with the same place and overlapping years instead.
- **Support follows the ticks, not a rule.**
  - The rule of ADR-0022 goes, with `entryFact`. That rule was "a Citation made in the Scan viewer supports the Fact that its Entry clearly records". An empty field supports nothing.
  - In the edit of an Entry, the pane lists each Fact that the Entry already supports as ticked (_Keep as source_), next to any offered change. When the person unticks it and saves, the Entry stops its support (Heikki, 2026-11-25).
  - The pane also lists a supported Fact that no line names: its date was emptied, or its kind changed.
  - Of two Facts of one kind, the pane keeps each that the Entry supports, and offers each that agrees. It never changes one into a twin of the other.
  - The Entry pane is the only place where the person sets support by hand. _Facts_ no longer lists sources to tick. The menu of a Fact edits or deletes it.
- **The Entry pane makes the people that it names.**
  - A Role with nobody in the tree yet takes a new person. The name is as the tree writes it. The spelling of the book stays in the Transcription.
  - A new child goes into the family of the named parents. A new parent goes in with the other parent. The new spouses of a marriage start a family.
  - The person chooses the sex of a new child in the Entry pane. The Role gives the sex of a parent.
  - At least one person that the Entry names must already be in the tree. So the tree stays one piece (the Cut rule).
  - A new tree starts as now, from its first person. The baptism of that person is the first Entry.
- **A household line or a burial names one person**, with no Role. That person is in the tree, or the person first adds them as a relative.
- **One way, not two.** The person enters what a church book says in the Entry pane in the Scan viewer. The _Facts_ section is for Facts with no church-book Entry, and for corrections. The Entry pane does not edit a Fact, except when the person ticks its change. _Facts_ does not change the dates of an Entry.
- **The same in each dataset.** Imported trees get the same Entry pane. Entries made before keep no dates until the person edits them. No migration copies the date of a Fact into an Entry, because that date would be a conclusion, not evidence.
- **GEDCOM** writes the date of the Entry in the `DATA` `DATE` of the citation, and the place in its text. The import reads them back for the Citations of the app (the round trip of ADR-0013).

## Considered options

- **The dates of the Entry pane only as a shortcut to the Facts** (no dates on the Entry). Rejected: the app could not show that a source and its Fact disagree.
- **Make the Facts at save, and ask only where they are different** (the first plan). Heikki rejected this: the app must not change the tree without a request.
- **Keep both when they are different** (a second Birth). Rejected: the tree should say one thing. The Entry already keeps the other.
- **The kind of the Entry from the name of the Book.** Rejected: the names of books with births, marriages and deaths together do not say so.
- **A household as one Entry, with its people in household Roles.** Later, if wanted: one line with one person is sufficient to support a Residence.
- **Start a new tree from an Entry** (no first person). Rejected: that gives two ways to start. The baptism of the first person does the same.

## Consequences

- A schema change: the kind of the Entry, and its dates and place. Datasets migrate when they open (ADR-0018).
- `entryEvent` (by the name of the Volume) gives only the first guess. `entryFact` and its automatic support go.
- The Entry pane without Roles shows the row of one person instead of _People on this line_ and _Add person…_.
- `books.ts` gets the burial book (_Kuolleiden ja haudattujen luettelot_).
- This amends ADR-0022 (support at creation) and ADR-0026 (what an Entry holds, and its Event from its Book).

## Amended 2026-12-01

Heikki (2026-12-01) asked that the lines name the Fact as the Facts list of the person panel does, with the same function, so that the two cannot drift apart. A line now reads "Add fact: Residence 1849–1858 · Tuorila, Wäisälä, Pieksämäki", "Source for: …" or "Change fact: …". _Use as source_ and _Keep as source_ became one _Source for_, because the tick box already shows if the Entry supports the Fact.
