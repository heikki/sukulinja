# A Photo can get a new version

Heikki wants to replace the file of a Photo with a new version. For example, he scans the picture again at a higher resolution, or he retouches it in another program and brings back a file of exactly the same size. The Photo must keep everything that the app knows about it. The Tags must move to the right place on the new file, also when the new scan has a different crop.

Heikki decided (2026-12-08):

- **_Replace with new version…_ in the menu of the Photo viewer picks the new file.** The Photo keeps its id, title, description, date, place, Origin, Reminders, related people and place on the Timeline. Only its file changes.
- **The app finds how the old picture lies on the new one.** It compares grey copies of the two pictures with a long side of 512 pixels at most. It tries each quarter turn, each scale from half to two times the long side, and each offset on small copies. Then it makes the best results more exact on larger copies. The fit is a turn, a scale and an offset (`PhotoFit`). The score of the fit is the normalised cross correlation of the two pictures where they overlap.
- **A sure fit replaces the file at once.** A score of 0.9 or more is sure. A lower score shows the new version with the moved Boxes, and the person chooses _Replace_ or _Cancel_. Below 0.6, the app tells that the new version seems to be another picture. It also tells this when the small details of the two pictures do not agree at the fit. Two different old photos often have the same light and dark areas, and then their score can be 0.8 (Heikki, 2026-12-31). This check leaves out the edges, because many prints have the same white border. Then the Boxes only scale with the size.
- **A new version of exactly the same size keeps each Box in place** when the two pictures agree, as after a retouch.
- **Each Box on the Photo moves with the fit.** That covers the Tags and the Boxes of the links of a family, a Fact or a Citation. A Box that falls mostly outside the new version goes. Its person stays on the Photo as a related person (ADR-0046).
- **The old file stays in the media folder** for now, while the app is in development. Nothing brings it back in the app.
- **The replace is a Change on the Photo:** "Replaced a photo with a new version", with the old and the new file name.

## Considered options

- **Feature matching (corner points and their descriptors).** Rejected for now: the app has no image library, and Bun.Image gives no features. The search with the correlation needs only Bun.Image and a few hundred lines.
- **Boxes moved by hand only.** Rejected: the different crop of a new scan is the case that Heikki asked for.
- **A delete of the old file.** Rejected for now: Heikki wants to keep it during the development.

## Consequences

- `POST /d/<slug>/api/matchPhoto` stores the new file and answers a `PhotoMatch`. It does not change the Photo. The operation `replacePhoto` gives the Photo the stored file and moves the Boxes.
- A comparison that the person cancels leaves its file in the media folder. A file that Bun cannot read goes at once.
- The comparison runs on the thread of the server for about 0.7 s.
- A sync matches the Photos of two datasets by their files. So after a replace in one dataset, a sync from the other dataset sees another Photo.
- The ChangeWhat `{ kind: 'photo', did: 'replace' }` is new.
- The PNG reader of the vision crop moved to `server/common/png.ts`, because the Photos also use it.
