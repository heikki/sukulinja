// A panel over the chart or a scan keeps its pointer events to itself.
// Without this, a click or a wheel turn in the panel also moves the view under it.

export const POINTER_EVENTS = ['mousedown', 'wheel', 'dblclick', 'contextmenu'];

export function stop(e: Event) {
  e.stopPropagation();
}

// Stops each event of `types` at `host`.
export function keepPointer(
  host: HTMLElement,
  types: readonly string[] = POINTER_EVENTS
) {
  for (const type of types) {
    host.addEventListener(type, stop);
  }
}
