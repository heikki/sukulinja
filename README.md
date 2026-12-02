# <img src="resources/icon.iconset/icon_128x128.png" alt="" width="40" align="top">&ensp;Sukulinja

Most family trees stop at "source: Mikkeli rippikirja 1790–1796, p. 214". Sukulinja goes the last step. Click the source and the page opens: the entry boxed, the household transcribed, and everyone it names cited to it.

Sukulinja is a genealogy editor for people who work with Finnish church books. It draws the tree as an hourglass chart, with portraits, around the person you look at. You can edit everything in it: people, families, facts, and the sources each fact rests on. The scans come from Astia, the National Archives' digital archive. Sukulinja keeps the tree's master copy, and you can export it to GEDCOM 7 at any time.

![Sukulinja](screenshot.png)

## Features

### The tree

An hourglass chart can centre on anyone. Bloodline ancestors are above, and descendants are below. Siblings, half-siblings and step-families are on the rows where they belong. When you move to another person, the chart animates the change, and the URL keeps the view. From a card's menu, you can add parents, spouses, children and siblings. You can also link someone who is already in the tree, or move a child to the right parents. The app does not let a deletion cut the tree in two.

### Facts and sources

You edit births, marriages, residences and the rest in the person panel. Each fact shows the citations that support it. A church-book entry records what its book says. It also offers to add or correct the facts that it supports.

### Church books

Sukulinja finds a parish's volumes in Astia. It links each church-book citation to the scan of its page. When it does not know the image, it estimates the image from the page number. In the scan viewer, you step through the volume and draw a box around the entry. Then you transcribe it and cite it for the child, the parents and the godparents at once.

The _Volumes_ view lists the books your tree works in. It also lists the volumes that should hold a person's baptism, childhood, marriages and burial, and shows what is downloaded. You can download a whole volume, or offload it to an external drive.

### Photos

This view shows every picture in the dataset, with the people tagged in it. To tag someone, draw a box around them. You can then use the tag as their portrait on the chart.

### Keeping track

_Changes_ lists everything done to the dataset, newest first. Each change takes you back to where it happened. _Reminders_ keep what you want to come back to. A reminder can be on a person, on a scan or on nothing in particular.

### In and out

Start a new tree from its first person, or import a GEDCOM, a GEDZIP or a MyHeritage export. Export a GEDZIP (GEDCOM 7 with photos) as a backup or to take the tree elsewhere. The app includes a House of Bourbon demo dataset.

## Experimental: Claude

These features use Claude through your own Anthropic API key, which you set in Settings. They are experiments, so expect rough edges. Check what they find before you rely on it. They write nothing until you confirm it.

- **Vision Match** reads the scans to find the entries that your estimated links point to. It boxes each entry as a suggestion, which you confirm or discard.
- **Page survey** reads how a volume numbers its pages. Every reference in that volume then lands closer.
- **Assistant**: ask about the tree in plain language. The assistant reads through the app's own operations, and it never sees anyone who may be living. It proposes changes with its reasons. You tick the ones you want and apply them.

## Setup

Sukulinja requires [Bun](https://bun.sh/). `bun dev` runs wherever Bun does. So far, the desktop app is built and tested on macOS only. Its code keeps macOS-only calls behind a platform check, but there is no Windows or Linux build yet.

```bash
bun install
bun dev       # serve the app in a browser
```

To build the app and install it to `/Applications` (macOS):

```bash
brew install openssl   # one-time
bun cert --create      # one-time: create a self-signed code-signing cert
bun install:app        # build, sign, and copy to /Applications
```
