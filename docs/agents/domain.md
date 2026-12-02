# Domain Docs

This file tells the engineering skills how to use the domain documentation of this repo when they explore the codebase.

## Read these before you explore

- **`GLOSSARY.md`** at the repo root, or
- **`GLOSSARY-MAP.md`** at the repo root, if it exists. It points to one `GLOSSARY.md` for each context. Read each one that is relevant to the topic.
- **`docs/adr/`**: read the ADRs about the area of your work. In multi-context repos, also look in `src/<context>/docs/adr/` for decisions of one context.

If one of these files does not exist, **continue without a message**. Do not report that it is missing, and do not suggest that you make it first. The `/domain-modeling` skill (through `/grill-with-docs` and `/improve-codebase-architecture`) makes them when a term or a decision becomes clear.

## File structure

Single-context repo (most repos):

```
/
├── GLOSSARY.md
├── docs/adr/
│   ├── 0001-event-sourced-orders.md
│   └── 0002-postgres-for-write-model.md
└── src/
```

Multi-context repo (with `GLOSSARY-MAP.md` at the root):

```
/
├── GLOSSARY-MAP.md
├── docs/adr/                          ← system-wide decisions
└── src/
    ├── ordering/
    │   ├── GLOSSARY.md
    │   └── docs/adr/                  ← context-specific decisions
    └── billing/
        ├── GLOSSARY.md
        └── docs/adr/
```

This repo is **multi-context**. `GLOSSARY-MAP.md` at the root points to the `GLOSSARY.md` of each context. All ADRs stay in `docs/adr/` at the root.

## Use the terms of the glossary

When your output names a domain concept (in an issue title, a refactor proposal, a hypothesis or a test name), use the term as `GLOSSARY.md` defines it. Do not use a synonym that the glossary tells you to avoid.

When the concept that you need is not in the glossary yet, this is a signal. Either you invent words that the project does not use (think again), or there is a real gap (record it for `/domain-modeling`).

## Report ADR conflicts

When your output contradicts an existing ADR, say so clearly. Do not override it silently:

> _Contradicts ADR-0007 (event-sourced orders), but worth reopening because…_
