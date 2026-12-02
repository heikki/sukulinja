# The app's server answers only its own window

The installed app serves its page and its API from a local `Bun.serve`, as `bun dev` does. That server holds the family tree, and it can delete or overwrite datasets. So only the window of the app can get in. Another machine on the network cannot. A browser on this Mac cannot either, also when Electrobun gives the URL of the app to that browser.

- **It listens on loopback only.** The setting is `hostname: '127.0.0.1'`. The Bun default is all interfaces. `bun dev` does the same, because it serves the same data.
- **A key for each launch, exchanged for a cookie.** Each launch makes a random key. The window opens on `/enter?key=…`. That route sets the key as an HttpOnly, `SameSite=Strict` cookie. Then it redirects to the page where the window was last, or to `/`. Each other request without that cookie gets a 403. The key never stays in a URL that the page can push, copy or give to the browser. A cookie from an earlier launch no longer matches.

`bun dev` has no key, because a person opens it in a browser.

## Considered options

- **Loopback only.** Rejected as the only measure: any browser on the Mac, and any web page that it has open, can still reach `127.0.0.1`.
- **The `views://` scheme of Electrobun instead of a server.** Rejected: the dev entry and the app entry would no longer share one request path. Also, the import progress streams over a long HTTP response.
- **The key in each URL, or in a header.** Rejected: an `<img>` or a navigation cannot send a header. A key in the URL gets into the history and into anything that copies the URL.

## Consequences

- When a browser opens the address of the app, it gets a bare 403: an empty page that says nothing about the app.
- Anything that needs the server from outside the window, such as a script, must go through `bun dev`. If necessary, set `SUKULINJA_DATA` to the data of the app.
