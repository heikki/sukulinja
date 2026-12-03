import { expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

// The formatter sorts the imports of a file in groups. It does not move an
// import over a side-effect import, such as "import './chart'", because the
// order of side effects can matter. So an "@/" import or a package import after
// a side-effect import makes a second group. This test finds such imports.
// The side-effect imports come after the "@/" imports and before the relative
// imports.

const SRC = join(import.meta.dir, '..', 'src');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return sourceFiles(path);
    return e.name.endsWith('.ts') ? [path] : [];
  });
}

const IMPORT =
  /^import\s+(?:(?<names>[^'";]*?)\s+from\s+)?['"](?<spec>[^'"]+)['"]/gm;

function lateImports() {
  const late: string[] = [];
  for (const file of sourceFiles(SRC)) {
    let sideEffect = false;
    for (const m of readFileSync(file, 'utf8').matchAll(IMPORT)) {
      const spec = m.groups?.spec ?? '';
      if (m.groups?.names === undefined) sideEffect = true;
      else if (sideEffect && !spec.startsWith('.')) {
        late.push(`${relative(SRC, file)}: ${spec}`);
      }
    }
  }
  return late.toSorted();
}

test('no "@/" or package import comes after a side-effect import', () => {
  expect(lateImports()).toEqual([]);
});
