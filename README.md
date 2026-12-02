# <img src="resources/icon.iconset/icon_128x128.png" alt="" width="40" align="top">&ensp;Sukulinja

Most family trees stop at "source: Mikkeli rippikirja 1790–1796, p. 214". Sukulinja goes the last step. Click the source and the page opens: the entry boxed, the household transcribed, and everyone it names cited to it.

Sukulinja is a genealogy editor for people who research their families in Finnish church books. You build the tree from the books themselves, and each fact rests on a page that you can open. You can download whole volumes from Astia, the National Archives' digital archive, so paging through them is fast.

![Sukulinja](screenshot.png)

## Experimental: Claude

These features use Claude through your own Anthropic API key, which you set in Settings. They are experiments, so expect rough edges. Check what they find before you rely on it. They write nothing until you confirm it.

- **Vision Match** reads the scans to find entries whose image Sukulinja only estimated from the page number. It boxes each entry as a suggestion, which you confirm or discard.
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
