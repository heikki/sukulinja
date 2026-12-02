# Issue tracker: Local Markdown

The issues and specs of this repo are markdown files in `.scratch/`.

## Conventions

- Each feature has one directory: `.scratch/<feature-slug>/`.
- The spec is `.scratch/<feature-slug>/spec.md`.
- Each implementation issue is one file at `.scratch/<feature-slug>/issues/<NN>-<slug>.md`, numbered from `01`. Never put all tickets in one file.
- Small items that are not a feature go in `.scratch/small/issues/<NN>-<slug>.md`, also one file each. When one grows into a feature, it moves to its own directory.
- A ticket means that we decided to build it. Known gaps and ideas without a decision go in `.scratch/someday.md`, each in one `##` section. Each section tells what is missing, in a few plain sentences. When we decide to build one, move it to a ticket.
- A `Status:` line near the top of each issue file records the triage state (see `triage-labels.md` for the role strings).
- Comments and conversation history go at the bottom of the file, under a `## Comments` heading.

## When a skill says "publish to the issue tracker"

Make a new file under `.scratch/<feature-slug>/`. Make the directory if necessary.

## When a skill says "fetch the relevant ticket"

Read the file at the given path. The user normally gives the path or the issue number.

## Wayfinding operations

`/wayfinder` uses these. The **map** is a file with one **child** file for each ticket.

- **Map**: `.scratch/<effort>/map.md`, with the Notes, Decisions-so-far and Fog sections.
- **Child ticket**: `.scratch/<effort>/issues/NN-<slug>.md`, numbered from `01`, with the question in the body. A `Type:` line records the ticket type (`research`, `prototype`, `grilling` or `task`). A `Status:` line records `claimed` or `resolved`.
- **Blocking**: a `Blocked by: NN, NN` line near the top. A ticket is unblocked when every file in that line is `resolved`.
- **Frontier**: the open, unblocked and unclaimed files in `.scratch/<effort>/issues/`. The lowest number goes first.
- **Claim**: set `Status: claimed` and save before any work.
- **Resolve**: add the answer under an `## Answer` heading and set `Status: resolved`. Then add a short pointer (the main point and a link) to Decisions-so-far in `map.md`.
