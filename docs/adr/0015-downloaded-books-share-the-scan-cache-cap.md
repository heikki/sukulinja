# Downloaded church books share the Scan cache's cap

A download of a Volume in the Church books view fetches all its Images into the Scan cache as normal cache. They count against the cap that the install sets. The least recently viewed Images go first, as for any viewed Image. This keeps the decision of 2026-10-21: the cap and that rule apply to all Images in the same way. A download fills the cache before an outage. It is not a second store.

## Considered options

- **Keep downloads outside the cap until the person removes them** (built first, then dropped on 2026-11-09). Rejected: it is a second concept to explain and manage (Keep, Remove, a second size in Settings, a list of kept Volumes in the settings file). The risk that it prevents is small with a 5 GB cap and Volumes of a few hundred MB.
- **Count downloads against the cap, but never evict them.** Rejected: when downloads alone fill the cap, either downloads stop or all other viewed Images go. So it adds rules and does not remove them.

## Consequences

- Sufficient later browsing can evict a downloaded Volume. The view shows how much of each Volume is on disk. A new download fetches only what is missing.
- The app saves nothing about a download. When the app quits, the download stops, and nothing continues at launch.
