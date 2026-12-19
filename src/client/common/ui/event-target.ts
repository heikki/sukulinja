// These functions give the element that an event came from, with its type.
// When the element is not of that type, they throw a TypeError.

// A constructor of an element type, such as HTMLInputElement.
type ElementType<T extends Element> = abstract new () => T;

// The element that sent the event: `e.target`.
export function targetOf<T extends Element>(e: Event, type: ElementType<T>) {
  const on = e.target;
  if (on instanceof type) return on;
  throw new TypeError(`The event target is not a ${type.name}.`);
}

// The element that has the listener: `e.currentTarget`.
export function currentTargetOf<T extends Element>(
  e: Event,
  type: ElementType<T>
) {
  const on = e.currentTarget;
  if (on instanceof type) return on;
  throw new TypeError(`The current target is not a ${type.name}.`);
}

// The text value of the element that sent the event. The element is a form
// control (an input, a textarea or a select), or a custom element with a
// string `value`, such as sl-line-field.
export function valueOf(e: Event) {
  const on = e.target;
  const value: unknown = on === null ? undefined : Reflect.get(on, 'value');
  if (typeof value === 'string') return value;
  throw new TypeError('The event target has no text value.');
}

// True when the checkbox that sent the event is on.
export function checkedOf(e: Event) {
  return targetOf(e, HTMLInputElement).checked;
}
