import type { ReactiveController, ReactiveControllerHost } from 'lit';

// The number of columns of a CSS grid, or null for no grid. A grid that the
// page does not show has one column.
export function gridColumns(grid: Element | null) {
  if (grid === null) return null;
  const columns = getComputedStyle(grid).gridTemplateColumns;
  return columns === 'none' ? 1 : columns.split(' ').length;
}

// Tells `tell` the number of columns of the grid that `selector` finds in the
// host. It tells after each update of the host and at each change of its
// width. It tells null when the host leaves the page.
export class GridColumns implements ReactiveController {
  private readonly resize = new ResizeObserver(() => {
    this.tellNow();
  });

  constructor(
    private readonly host: ReactiveControllerHost & HTMLElement,
    private readonly selector: string,
    private readonly tell: (count: number | null) => void
  ) {
    host.addController(this);
  }

  private tellNow() {
    const root = this.host.shadowRoot ?? this.host;
    this.tell(gridColumns(root.querySelector(this.selector)));
  }

  hostConnected() {
    this.resize.observe(this.host);
  }

  hostUpdated() {
    this.tellNow();
  }

  hostDisconnected() {
    this.resize.disconnect();
    this.tell(null);
  }
}
