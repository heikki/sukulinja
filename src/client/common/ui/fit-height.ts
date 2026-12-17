import type { ReactiveController, ReactiveControllerHost } from 'lit';

// Grows or shrinks the text field in `root` to the height of its text. The
// height includes the border and a horizontal scrollbar. A `max-height` in its
// styles still applies, and the field then scrolls.
export function fitHeight(root: ParentNode) {
  const area = root.querySelector('textarea');
  if (area === null) return;
  area.style.height = 'auto';
  const border = area.offsetHeight - area.clientHeight;
  area.style.height = `${area.scrollHeight + border}px`;
}

// Fits the text field of a form to its text after each update of the host.
// After the first update, it also puts the focus on the field that `focus`
// finds. The dialog opens in a microtask (formDialog). The field has no height
// before that, so the first fit and the focus come after the open.
export class FitTextarea implements ReactiveController {
  private opened = false;

  constructor(
    private readonly host: ReactiveControllerHost & { renderRoot: ParentNode },
    private readonly focus = 'textarea'
  ) {
    host.addController(this);
  }

  hostUpdated() {
    const root = this.host.renderRoot;
    if (this.opened) {
      fitHeight(root);
      return;
    }
    this.opened = true;
    queueMicrotask(() => {
      fitHeight(root);
      root.querySelector<HTMLElement>(this.focus)?.focus();
    });
  }
}
