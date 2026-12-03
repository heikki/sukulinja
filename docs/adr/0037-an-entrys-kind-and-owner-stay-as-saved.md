Status: accepted (2026-11-26)

# An Entry's kind and owner stay as saved

Support belongs to a Citation (ADR-0022). But the Entry pane lists only the Facts of the owner of the Entry. For a baptism, the owner is the child. For a marriage, it is the family of the couple. For a burial or a household line, it is the one person (ADR-0033). An architecture review (Heikki, 2026-11-26) found support that the pane cannot show or take back:

- A child changed into the father keeps the support of the Birth of that child. ADR-0026 says: "a changed Role keeps the Citation of the person".
- A baptism changed into a marriage leaves the Facts of the child supported.
- `support_fact` of the assistant takes any Citation of the person.

Also, an edit of a marriage made its couple a family again each time they were not one. So a couple unlinked in the tree came back with a ticked _Add Marriage_.

The decision:

- **The kind and the owner of a saved Entry do not change.** In _Edit entry_, they show as text with a _Change…_ link. A change of either saves a new Entry with the same Box and Transcription, and removes the old Entry in the same transaction. The app calculates its lines as for a new Entry. It lists the Facts of the old owner that the Entry supported as _no longer its source_. So the Citation of the owner of an Entry is always the Citation that it was made with.
- **The person chooses an empty kind one time, and fills an empty owner Role.** Entries made before ADR-0033, and those imported from a GEDCOM citation with no `EVEN`, have no kind. A marriage can name only its groom. To choose or fill one is an edit, not a new Entry. After that, it stays.
- **The person edits everything else as now:** the Box, the Transcription, the dates and place, the ticks, and each person who is not the owner, in any of their Roles.
- **The Citation of an Entry supports only the Facts of its owner,** whatever sets it: the Entry pane, the assistant or the import. `support.ts` checks this one time for all of them. One function, `entryOwner` in `common/entries/owner.ts`, tells the owner to the lock, the lines and the support (2026-12-03). Other Citations support the Facts of their owner as before.
- **An edit makes no family.** Only the creation of an Entry makes the couple of a marriage a family. _Place entry_ also creates its Entry, unless the record joins an older Entry (ADR-0026, 2026-12-03).
- **The tree can change under an Entry, and the app corrects neither.**
  - The Entry says what the book says, and whom Heikki took it to name. The tree is the conclusion.
  - An unlinked couple, or a child moved to other parents, does not say which of the people of the Entry was wrong.
  - The Entry pane says so above its lines ("Matti and Kaisa aren't a couple in the tree"). It uses the same rule as the tree-quality check "An Entry names the people the tree gives it". It offers no _Add Marriage_ for a couple who are not a family.
  - Heikki corrects it in the pane: another person in the Role, or the Role left empty.
- **A save checks that the tree did not change after the pane listed its lines.** It uses the last Change at that time, not the lines that the pane sends.

## Considered options

- **The pane lists each support of each Citation of the Entry.** A changed Role, kind or owner lists the old support to take back (option A of the review). Rejected for now: each change of owner becomes a case to handle. It is the fallback if the lock is too strict.
- **Support on the Entry**, `entry_facts(entry_id, fact_id)`, with `fact_citations` kept for other sources (option B). Rejected: it needs a migration, two support tables and changes to the GEDCOM round trip, for what the lock gives.
- **Support calculated from the dates of the Entry** (option C), with nothing stored. Rejected: it is a fuzzy match. It gives no _Keep as source_ for a Fact that is different, and Entries with no dates support nothing.
- **Keep the assistant away from the Citations of Entries.** Heikki rejected this: the assistant could not support a Fact from a baptism. The owner-only rule keeps what the assistant does visible in the pane.
- **When the tree changes, ask whom to take out of the Entry.** Rejected: an unlinked couple does not tell which of the two was wrong.

## Consequences

- This amends ADR-0026 (a changed Role keeps the Citation of the person, but not for the owner) and ADR-0033 (the person chooses the kind on the pane one time only).
- A one-time script takes back support that a changed Role or kind made before, if it finds some.
- Two Facts of one kind (only an import brings them) become a tree-quality check, not a line that points to _Sources_.
- A way by hand to set the support of Citations that are not of an Entry waits until it is necessary. The assistant does it in the meantime.

Amended 2026-12-04: the code moved in the layout change. `common/entries/owner.ts` is now `shared/entries/owner.ts`.
