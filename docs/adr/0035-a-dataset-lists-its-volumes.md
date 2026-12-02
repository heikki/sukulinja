# A dataset lists its Volumes; the install keeps what's known of them

The Church books view listed the archives of a dataset, and the Volumes of an archive in the order of Astia. Each was one long list, with no series, no years to filter by, and nothing about the Selected person. The person looked for another Volume in three places, and each place worked in its own way. Heikki (2026-11-19) asked for these changes:

- the tab becomes a list of the books in use, clear at a glance;
- a picker adds books to it, and the person can remove them;
- the tab manages all that books share: downloads, and later offloading.

The decision:

- **The tab is the Book list, named Volumes.** It holds each Volume that the Citations of the dataset link into, and the Volumes that the person added by hand. It is a table by archive, with the Volumes of each archive by series and years. Its name is Volumes, not Church books, because Astia holds other sources than church books, and the app will cite them too (Heikki chose the name).
- **Only the list of Volumes belongs to the dataset.** Added Volumes are in a table of the dataset, `listed_books` (schema 14), with the archive that holds each one. The app reads cited Volumes from the Citations, so the list never goes out of step with them. The parts of a Volume on disk, its download and its Page pins stay with the install (ADR-0015). So the app downloads a Volume and reads its pages one time for all datasets. The removal of a Volume from the list leaves its Images on disk.
- **A cited Volume stays.** The person can remove only a Volume added by hand that no Citation links into.
- **An addition is not a Change.** The list says what the dataset works in, not what the tree says. As for a Reminder, it writes no Change, and no export carries it.
- **One picker finds Volumes.** It is a modal over the window. It shows the parishes, the Volumes that fit the Expected entries of the Selected person, and the Volumes of a parish by series, filtered by a series or a year. It adds to the list or opens a Volume.

## Considered options

- **One list for each install.** Rejected: the number of Citations that link into a Volume belongs to a dataset, and trees work in different parishes.
- **Downloads and page numbers for each dataset.** Heikki rejected this: the app would download and read the same Volume two times for nothing.
- **Store cited Volumes in the table too.** Rejected: each Citation made or deleted would have to update it.

## Consequences

- The tab has a second mode, _All trees_. It is a view of each Volume with something on this computer, shared by all datasets: downloads, checked page numbers and later offloading. It also shows the Book list of each dataset, and counts the Citations of all datasets. Before, a Volume that another tree cites disappeared from it when its Images were removed (Heikki, 2026-11-27). The removal of a Volume from the list there still removes it only from the list of this dataset.
- _Change Volume…_ in the Scan viewer opens the same picker.
