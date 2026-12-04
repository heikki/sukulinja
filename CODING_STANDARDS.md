# Coding standards

Read this file at review (`/code-review`). It lists the judgement calls that no linter, typecheck or test makes. `bun run verify` checks all other rules. Do not copy those rules into this file.

## Architecture

- Put a feature in the module that owns its concept. Use the interface of that module. The client, the `shared` operations and the server each do only their own part.
- A **bolt-on** is a change that fits only when it adds a special case to unrelated code. Flag each bolt-on. Name the refactor that gives the feature a natural place.
- Define a concept once. A second copy of a rule, a type or a mapping is a finding. This is true also when the two copies agree today. For example, the client must not calculate again a result that the server decides.

## Where code goes

- In the client, the folders follow the parts on the screen. Put a new component under the part that shows it.
- Put client code under the folder that uses it. When a second part starts to use the code, move the code to `client/common`. A move down or to `common` is not always possible, because it can make a folder cycle. Then leave the code where it is.
- Keep the client state in `client/common/state`, in its topic folder. Do not move a store into a part, also when only one part uses it. Most state code is shared between parts, and stores in parts need more wiring.
- Put code in `src/shared` only when both the client and the server use it.
- Each file imports the custom element that it shows. Do not trust an import in another file to register the element.

## Cost of list views

- Keep the work for each row of a list or a table cheap. The cost must grow with the number of rows that the list shows. The cost must not grow with rows × references, Images or datasets.
- Some work must read all the references or Images of a Volume. Get the result of that work for one row when the person asks for it (hover, focus, open). Or calculate the result one time for the full list.
- The same rule applies to all data that a panel loads when it opens or when the tab changes. The person waits for that load each time.

**Why:** The All trees tab once took about 10 s to open. Each row read the cited Images of its Volume, to show the space that an offload makes free. Commit d043ef3 fixed this.
