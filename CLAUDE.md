# CLAUDE.md

## Agent skills

### Issue tracker

Issues for this repo live as local markdown files under `.scratch/<feature>/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Canonical strings: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Multi-context layout: `GLOSSARY-MAP.md` at the repo root points at each context's `GLOSSARY.md`; ADRs in `docs/adr/`. See `docs/agents/domain.md`.

## Writing comments and commit messages

Write code comments and commit messages in the style of ASD-STE100 Simplified Technical English. Follow its writing rules. Do not try to follow its approved dictionary.

- Give one idea in each sentence. Keep a sentence to 20 words or fewer.
- Use the active voice. Say who or what does the action.
- Write complete sentences. Keep the articles, nouns and verbs. Write "the same card a modal uses", not "the card a modal's is".
- Give each word one meaning and one part of speech. "Read" is a verb, not a noun.
- Use the terms in the GLOSSARY.md files as technical names.

Commit messages: a short, plain, imperative subject, like "Ask before clearing the scan cache". Body only if the why isn't obvious, in 1–2 sentences.

## Review

Before reporting a feature or fix done, run `/code-review` since the commit before the work's first one, and fix or raise what it finds. Its judgement rules are in `CODING_STANDARDS.md`.
