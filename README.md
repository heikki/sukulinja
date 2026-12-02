# <img src="resources/icon.iconset/icon_128x128.png" alt="" width="40" align="top">&ensp;Sukulinja

Most family trees stop at "source: Mikkeli rippikirja 1790–1796, p. 214". Sukulinja goes the last step. Click the source and the page opens: the entry boxed, the household transcribed, and everyone it names cited to it.

Sukulinja is a genealogy editor for people who research their families in Finnish church books. You build the tree from the books themselves, and each fact rests on a page that you can open. The scans come from Astia, the National Archives' digital archive. Sukulinja keeps the tree's master copy, and you can export it to GEDCOM 7 at any time.

![Sukulinja](screenshot.png)

## Features

### The tree

The chart is where you work. Move from person to person, and add relatives as the church books reveal them. A deletion can never cut the tree in two.

### Facts and sources

You edit facts in the person panel, each with the citations that support it. A church-book entry offers to add or correct the facts that it supports.

### Church books

Sukulinja finds a parish's volumes in Astia and links each citation to the scan of its page. In the scan viewer, you box the entry, transcribe it and cite it for everyone it names at once. The _Volumes_ view shows the books your tree uses and what is downloaded. You can offload volumes to an external drive.

### Photos

Draw a box to tag a person in a picture, and use the tag as their portrait.

### Keeping track

_Changes_ lists everything done to the dataset, and each change leads back to where it happened. _Reminders_ keep what you want to come back to.

### In and out

Start a new tree, or import a GEDCOM, a GEDZIP or a MyHeritage export. Export a GEDZIP (GEDCOM 7 with photos) as a backup or to take the tree elsewhere. The app includes a House of Bourbon demo dataset.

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
