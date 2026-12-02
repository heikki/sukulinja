// The work on the page numbers of a Volume from the Volumes tab (ADR-0032). A
// right-click on its row opens the menu. The menu marks them as checked or as
// none, or removes the mark. Without a mark, it also offers a page survey
// (while the Assistant is on), and the removal of read or set pages. Each step
// asks first when it removes data permanently.

import { html, nothing } from 'lit';

import type { Point } from '@/client/pan-zoom';
import type { PageMark, VolumesRow } from '@/common/types';

import '../ask';
import '../context-menu';

import type { Ask } from '../ask';
import type { MenuItem } from '../context-menu';

// An open menu: its Volume and its open location in the tab. With `ask`, it is
// the question before a step that removes pages.
export interface PagesMenu {
  book: VolumesRow;
  at: Point;
  ask?: { ask: Ask; run: () => void };
}

export interface PagesActions {
  mark: (book: VolumesRow, as: PageMark | null) => void;
  // The label of the model of a survey. It is null while the Assistant is off.
  model: string | null;
  // Each gets the location of the menu, for a question there. The menu is
  // closed when they run.
  survey: (book: VolumesRow, at: Point) => void;
  clear: (book: VolumesRow, at: Point) => void;
}

export function pagesItems(
  book: VolumesRow,
  at: Point,
  on: PagesActions
): MenuItem[] {
  function mark(as: PageMark | null) {
    return () => {
      on.mark(book, as);
    };
  }
  if (book.pages === 'checked') {
    return [{ label: 'Unmark page numbers checked', run: mark(null) }];
  }
  if (book.pages === 'none') {
    return [{ label: 'Unmark no page numbers', run: mark(null) }];
  }
  const items: MenuItem[] = [];
  if (on.model !== null) {
    items.push({
      label: 'Survey page numbers',
      detail: on.model,
      run: () => {
        on.survey(book, at);
      }
    });
  }
  if (book.pages === 'read') {
    items.push({
      label: 'Clear page numbers',
      run: () => {
        on.clear(book, at);
      }
    });
  }
  items.push(
    { label: 'Mark page numbers checked', run: mark('checked') },
    {
      label: 'Mark as no page numbers',
      detail: 'References place the volume only',
      run: mark('none')
    }
  );
  return items;
}

function images(n: number) {
  return n === 1 ? '1 Image' : `${n} Images`;
}

// The questions before a survey removes pages set by hand, and before a clear
// removes every read or set page.
export function surveyAsk(byHand: number) {
  return `The survey takes away ${byHand === 1 ? 'the page' : `${byHand} pages`} set by hand in this Volume.`;
}

export function clearAsk(pinned: number) {
  return `Takes away the page numbers read or set on ${images(pinned)} of this Volume.`;
}

// The menu, or its question with Cancel and the step.
export function renderPagesMenu(
  menu: PagesMenu | null,
  on: PagesActions,
  close: () => void
) {
  if (menu === null) return nothing;
  const { ask } = menu;
  if (ask !== undefined) {
    return html`<sl-ask
      .ask=${ask.ask}
      .at=${menu.at}
      @cancel=${close}
      @confirm=${() => {
        close();
        ask.run();
      }}
    ></sl-ask>`;
  }
  return html`<sl-context-menu
    .items=${pagesItems(menu.book, menu.at, on).map((i) => ({
      ...i,
      run: () => {
        close();
        i.run();
      }
    }))}
    .at=${menu.at}
    @close=${close}
  ></sl-context-menu>`;
}
