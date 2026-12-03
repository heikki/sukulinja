import { expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, normalize, relative, sep } from 'node:path';

const SRC = join(import.meta.dir, '..', 'src');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return sourceFiles(path);
    const isSource = e.name.endsWith('.ts') && !e.name.endsWith('.test.ts');
    return isSource ? [path] : [];
  });
}

const files = new Set(sourceFiles(SRC));

// Imports with "type" count too, because they tie the modules together.
const IMPORT =
  /^(?:import|export)\s+(?:[^'";]*?\sfrom\s+)?['"](?<spec>[^'"]+)['"]/gm;

function resolved(from: string, spec: string) {
  if (!spec.startsWith('@/') && !spec.startsWith('.')) return null;
  const base = (
    spec.startsWith('@/')
      ? join(SRC, spec.slice(2))
      : normalize(join(dirname(from), spec))
  ).replace(/\.js$/, '');
  const found = [`${base}.ts`, join(base, 'index.ts'), base].find((p) =>
    files.has(p)
  );
  return found ?? null;
}

// The two entries under the folder that holds both files. An entry is a file
// or a folder. They are the same entry when both files are in it.
function siblings(from: string, to: string) {
  const a = relative(SRC, from).split(sep);
  const b = relative(SRC, to).split(sep);
  let i = 0;
  while (a[i] === b[i]) i++;
  const parent = a.slice(0, i).join('/');
  return [`${parent}/${a[i]}`, `${parent}/${b[i]}`] as const;
}

function edges() {
  const out = new Map<string, Set<string>>();
  for (const from of files) {
    for (const m of readFileSync(from, 'utf8').matchAll(IMPORT)) {
      const to = resolved(from, m.groups?.spec ?? '');
      if (to === null) continue;
      const [a, b] = siblings(from, to);
      if (!out.has(a)) out.set(a, new Set());
      out.get(a)!.add(b);
    }
  }
  return out;
}

// Tarjan's algorithm. Each group of entries that reach each other is a cycle.
function cycles(graph: Map<string, Set<string>>) {
  const index = new Map<string, number>();
  const low = new Map<string, number>();
  const stack: string[] = [];
  const found: string[][] = [];
  function visit(v: string) {
    index.set(v, index.size);
    low.set(v, index.get(v)!);
    stack.push(v);
    for (const w of graph.get(v) ?? []) {
      if (!index.has(w)) {
        visit(w);
        low.set(v, Math.min(low.get(v)!, low.get(w)!));
      } else if (stack.includes(w)) {
        low.set(v, Math.min(low.get(v)!, index.get(w)!));
      }
    }
    if (low.get(v) !== index.get(v)) return;
    const group = stack.splice(stack.indexOf(v));
    if (group.length > 1) found.push(group.toSorted());
  }
  for (const v of graph.keys()) if (!index.has(v)) visit(v);
  // The order of the files differs between systems, so the result is sorted.
  return found.toSorted((a, b) => a.join().localeCompare(b.join()));
}

// The known cycles. Each goes only through imports with "type". Most are types
// that refer to each other. Remove a cycle from this list when it is gone. Do
// not add a cycle to it.
const KNOWN = [
  ['server/citations/myheritage', 'server/citations/references.ts'],
  [
    'server/citations/myheritage/references.ts',
    'server/citations/myheritage/scans.ts',
    'server/citations/myheritage/vision'
  ],
  [
    'common/types/books.ts',
    'common/types/citations.ts',
    'common/types/entries.ts',
    'common/types/page-numbering.ts',
    'common/types/photos.ts',
    'common/types/tree.ts'
  ],
  [
    'common/page-numbering/index.ts',
    'common/page-numbering/runs.ts',
    'common/page-numbering/unnumbered.ts'
  ],
  [
    'client/components/tree-view/build/nodes/family-node.ts',
    'client/components/tree-view/build/nodes/person-node.ts'
  ],
  ['client/pan-zoom/bounds.ts', 'client/pan-zoom/transform.ts'],
  [
    'client/state/viewer/pending-change.ts',
    'client/state/viewer/pending-entry.ts'
  ]
];

test('no two folders or files import each other, also through others', () => {
  expect(cycles(edges())).toEqual(
    KNOWN.toSorted((a, b) => a.join().localeCompare(b.join()))
  );
});
