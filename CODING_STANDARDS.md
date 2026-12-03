# Coding standards

Read this file at review (`/code-review`). Do not read it while you implement. It lists the judgement calls that no linter, typecheck or test makes. `bun run verify` enforces the other rules, and those rules stay there.

## Architecture

- Put a feature in the module that owns its concept, behind the interface of that module. The client, the `shared` operations and the server each do only their own part.
- Sometimes a change fits only when it threads a special case through unrelated code. Such a change is a **bolt-on**. Flag it, and name the refactor that gives the feature a natural home.
- Define a concept once. A second copy of a rule, a type or a mapping is a finding, even when the two copies agree today. For example, the client must not compute again what the server already decides.

## Cost of list views

- Keep the work for each row of a list or table cheap. The cost must grow with the number of rows that the list shows. It must not grow with rows × references, images or datasets.
- Some work must walk the references or images of a volume. Fetch the result of that work for one row on demand (hover, focus, open), or compute it once for the whole list.
- The same rule applies to all data that a panel loads when it opens or when the tab changes. A person waits for that load each time.

**Why:** The All trees tab once took about 10 s to open. Each row resolved the cited images of its volume, to show what offloading would free. Commit d043ef3 fixed this.
