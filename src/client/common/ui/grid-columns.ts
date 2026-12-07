// The number of columns of a CSS grid, or null for no grid. A grid that the
// page does not show has one column.
export function gridColumns(grid: Element | null) {
  if (grid === null) return null;
  const columns = getComputedStyle(grid).gridTemplateColumns;
  return columns === 'none' ? 1 : columns.split(' ').length;
}
