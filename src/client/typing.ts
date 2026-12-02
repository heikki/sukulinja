// True when a key is pressed in a text field. Then the key belongs only to the
// field and is not a shortcut for the view under it.
export function typing(e: KeyboardEvent) {
  const on = e.composedPath()[0];
  return (
    on instanceof HTMLInputElement ||
    on instanceof HTMLTextAreaElement ||
    on instanceof HTMLSelectElement
  );
}

// A keydown listener for a field. Keys in the field stay in the field and do
// not reach the shortcuts of the page.
export function keepTyping(e: KeyboardEvent) {
  if (typing(e)) e.stopPropagation();
}
