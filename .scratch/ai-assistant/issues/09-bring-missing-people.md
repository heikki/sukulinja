# The assistant brings the people this tree lacks from another dataset

Status: ready-for-agent

Heikki, 2026-12-02: he reads the MyHeritage export again into a new dataset, to edit it from the start. The old dataset (Sukulinja) holds people he added in the app that MyHeritage doesn't have. He wants those people in the new dataset. The assistant does it: it reads the other dataset, lists who is extra, and proposes each one with the operations a user adds people with. Each item can be ticked or left out.

A simple import is enough: names, sex, the person's own Facts and the relationships. No sources.

## What

- **Reading another dataset.** Read operations list the install's other datasets, list the people of one that this tree lacks, and read one of them. A person from MyHeritage carries the same `uid` in both datasets, so the tool matches them by it and says who each relative is here. A person added in the app has no such twin: the tool names people here with the same name and close birth years, and Claude judges. Who may be living stays left out, as in this tree (ADR-0025).
- **Adding a person as someone's relative.** A write that proposes `addRelative`: a new person by name and sex, as the father, mother, spouse, sibling or child of someone here, with their own Facts added after (`addFact`). The someone can be a person that an earlier item of the same Proposal adds, so a line of several new people can be proposed at once. That item must be applied first; a later item uses the id it made.
- Each item is a normal Change made via the assistant (ADR-0028). Nothing is imported into the dataset, so ADR-0021 holds.

## Left out for now

- A marriage's Facts (MARR, DIV) for a new couple: `addRelative` answers only the person's id, not the new family's.
- Linking someone already here as a new person's relative (`who: { personId }`).
- A batch tool: items that refer to each other can't be parts of one batch.

## Comments
