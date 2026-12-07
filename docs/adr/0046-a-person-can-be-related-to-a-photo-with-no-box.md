# A person can be related to a Photo with no Box

Heikki wants to link a person to a Photo where the person is not seen. For example, the Photo shows the funeral of that person. Before this, the app linked a person to a Photo only with a Tag, and each Tag has a Box. An import could already link a person with no Box, and the Photo viewer listed that person with the tagged people. But the app could not make or remove such a link.

GEDCOM 7 has this already. The OBJE of a person is a link to the OBJE record, and its CROP is optional. A link with no CROP links the whole Photo to the person.

Heikki decided (2026-12-07):

- **A related person is a person with a link to the Photo and no Box.** The link is a media link of the person with no CROP, as the import makes it. Schema does not change.
- **The menu of the Photo has _Add related person…_.** It opens the same person choice as a new Tag, with the heading "Who is related?". It does not offer the people that are already on the Photo. The add saves immediately.
- **People here lists the related people under their own heading, "Related people".** The tagged people come first, with no heading, as before. A right-click on the row of a related person offers _Remove from photo_. The removal saves immediately and does not ask, because the link has no Box to lose.
- **A Tag of a related person gives their link the Box.** So a person has one link to a Photo, as in a GEDZIP that another program writes.
- **A new or removed related person is a Change on the person:** "Added as related to a photo" and "Removed as related to a photo".
- **A Photo with no Box of the person is their portrait only when no one has a Tag on it.** The portrait is still the first Photo of the person in link order. A single portrait from MyHeritage often has no CROP, so it stays the portrait. A group photo of a funeral, with Tags of other people, does not become the portrait of the dead person.
- **The sync brings the related people as it brings Tags.** A new or removed related person there is the same Change here. A Tag there of a related person here gives the link here the Box.

## Considered options

- **A heading "Not in the photo".** Rejected: an imported link with no Box can be of a person who is in the Photo, with no Box drawn.
- **Two headings, "Tagged" and "Linked".** Rejected: Heikki chose one heading for the related people only.

## Consequences

- `relate` and `unrelate` are new operations on a Photo. `untag` still removes each link of a tagged person.
- The ChangeWhat kinds `relate` and `unrelate` are new.
- The portrait query of the tree skips a link with no Box on a Photo with a Tag.
