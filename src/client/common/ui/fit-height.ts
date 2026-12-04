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
