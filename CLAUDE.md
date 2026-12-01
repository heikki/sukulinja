# CLAUDE.md

## Agent skills

### Issue tracker

Issues for this repo live as local markdown files under `.scratch/<feature>/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Canonical strings: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Multi-context layout: `GLOSSARY-MAP.md` at the repo root points at each context's `GLOSSARY.md`; ADRs in `docs/adr/`. See `docs/agents/domain.md`.

## Writing comments and commit messages

Code comments and commit messages must be clear at a glance.

- Write plain, complete sentences. One idea per sentence.
- Don't leave out the noun or verb for the reader to fill in. Write "the same card a modal uses", not "the card a modal's is"; "where the open header has it", not "where the open header's is".
- Don't chain clauses with commas and colons. Split them into sentences.
- Prefer everyday words over compressed or clever phrasing.

Commit messages: a short, plain, imperative subject, like "Ask before clearing the scan cache". Body only if the why isn't obvious, in 1–2 sentences.

## Review

Before reporting a feature or fix done, run `/code-review` since the commit before the work's first one, and fix or raise what it finds. Its judgement rules are in `CODING_STANDARDS.md`.
