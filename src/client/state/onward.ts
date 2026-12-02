import type { Selected } from './selected';
import { viewerOpening } from './source-open';
import type { LinkOpen } from './source-open';

// The moves of the Scan viewer that the next Citation needs.
interface Moves {
  openNow: (source: LinkOpen) => void;
  open: (source: LinkOpen) => void;
  close: () => void;
  closeNow: () => void;
}

// The next view of the Scan viewer after the selection of another person
// (ADR-0011). A citation that a person picked in the viewer opens immediately.
// A Citation from a list opens after the Links of the person come. Any other
// selection closes the viewer.
export function viewerOnward(selected: Selected, viewer: Moves) {
  let noted:
    | { personId: number; source: LinkOpen }
    | { personId: number; citationId: number }
    | null = null;
  // Counts the moves of the viewer. So the state drops a Citation that waits
  // for its Links after the viewer moves to another view.
  let moves = 0;

  // Opens a Citation of the Selected person as the panel does: at its Link, or
  // in a search through the Volumes of its parish. The result is null when no
  // open is possible.
  function citationOpen(citationId: number): LinkOpen | null {
    const source = selected.sources
      .get()
      .flatMap((g) => g.sources)
      .find((s) => s.citation.id === citationId);
    return source === undefined ? null : viewerOpening(source);
  }

  // The view stays until the Links of the person come. So a move from one
  // Citation to another in the same Volume only changes the Image. When no open
  // is possible, the view stays, unless it showed another person.
  async function openCitation(
    personId: number,
    citationId: number,
    { newPerson }: { newPerson: boolean }
  ) {
    const at = ++moves;
    await selected.select(personId);
    if (at !== moves || selected.id.get() !== personId) return;
    const next = citationOpen(citationId);
    if (next !== null) viewer.open(next);
    else if (newPerson) viewer.close();
  }

  // A citation from the viewer, of a person that is not selected yet.
  function pick(personId: number, source: LinkOpen) {
    noted = { personId, source };
  }

  // As the `toCitation` of Viewer.
  function toCitation(personId: number, citationId: number) {
    if (personId === selected.id.get()) {
      void openCitation(personId, citationId, { newPerson: false });
      return null;
    }
    noted = { personId, citationId };
    return personId;
  }

  // Gets a call after the selection of `id`.
  function selectedNow(id: number) {
    const going = noted?.personId === id ? noted : null;
    noted = null;
    if (going === null) viewer.closeNow();
    else if ('source' in going) viewer.openNow(going.source);
    else void openCitation(id, going.citationId, { newPerson: true });
  }

  // Gets a call when the viewer moves.
  function moved() {
    moves++;
  }

  return { moved, pick, toCitation, selected: selectedNow };
}
