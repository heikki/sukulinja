import { expect, test } from 'bun:test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, normalize, relative } from 'node:path';

// The client keeps its screens in a tree of folders. The tree follows the
// components on the screen. The root component is in client/index.ts. A part
// is a folder whose index.ts registers a component. A part can hold more
// parts, as a component holds other components. Code that two or more parts
// use goes to client/common.
//
// This test checks the tree. A file in a part imports only from its own part,
// from the parts under it and from client/common. The files in the root of
// client can import all parts. A file in client/common imports no part.
//
// The rules on import paths apply to all of src, also to the server.

const SRC = join(import.meta.dir, '..', 'src');
const CLIENT = join(SRC, 'client');
const COMMON = join(CLIENT, 'common');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return sourceFiles(path);
    return e.name.endsWith('.ts') ? [path] : [];
  });
}

const IMPORT =
  /^(?:import|export)\s+(?:[^'";]*?\sfrom\s+)?['"](?<spec>[^'"]+)['"]/gm;

function resolved(from: string, spec: string) {
  if (!spec.startsWith('@/') && !spec.startsWith('.')) return null;
  const base = spec.startsWith('@/')
    ? join(SRC, spec.slice(2))
    : normalize(join(dirname(from), spec));
  return (
    [`${base}.ts`, join(base, 'index.ts'), base].find((p) => existsSync(p)) ??
    null
  );
}

function isPart(dir: string) {
  const index = join(dir, 'index.ts');
  return (
    existsSync(index) && readFileSync(index, 'utf8').includes('@customElement(')
  );
}

// The part of a file is the nearest folder above it that is a part. For a file
// in the root of client, it is client.
function partOf(file: string) {
  let dir = dirname(file);
  while (dir !== CLIENT && !isPart(dir)) dir = dirname(dir);
  return dir;
}

function within(path: string, dir: string) {
  return path === dir || path.startsWith(`${dir}/`);
}

function wrongImports() {
  const wrong: string[] = [];
  for (const from of sourceFiles(CLIENT)) {
    for (const m of readFileSync(from, 'utf8').matchAll(IMPORT)) {
      const to = resolved(from, m.groups?.spec ?? '');
      if (to === null || !within(to, CLIENT) || within(to, COMMON)) continue;
      const ok = !within(from, COMMON) && within(to, partOf(from));
      if (!ok) wrong.push(`${relative(SRC, from)} -> ${relative(SRC, to)}`);
    }
  }
  return wrong.toSorted();
}

test('each part imports only its own parts and client/common', () => {
  expect(wrongImports()).toEqual([]);
});

// An import of a file under the folder of the importer is relative, as
// "./chart". An "@/" path is for a file in another branch of the tree.
function longImports() {
  const long: string[] = [];
  for (const from of sourceFiles(SRC)) {
    for (const m of readFileSync(from, 'utf8').matchAll(IMPORT)) {
      const spec = m.groups?.spec ?? '';
      if (!spec.startsWith('@/')) continue;
      if (join(SRC, spec.slice(2)).startsWith(`${dirname(from)}/`)) {
        long.push(`${relative(SRC, from)} -> ${spec}`);
      }
    }
  }
  return long.toSorted();
}

test('a file imports the files under its folder by a relative path', () => {
  expect(longImports()).toEqual([]);
});

// A relative path goes only down the tree. A file in another folder, also a
// parent folder, takes the "@/" path.
function upImports() {
  const up: string[] = [];
  for (const from of sourceFiles(SRC)) {
    for (const m of readFileSync(from, 'utf8').matchAll(IMPORT)) {
      const spec = m.groups?.spec ?? '';
      if (spec === '..' || spec.startsWith('../')) {
        up.push(`${relative(SRC, from)} -> ${spec}`);
      }
    }
  }
  return up.toSorted();
}

test('a file imports up the tree only by an "@/" path', () => {
  expect(upImports()).toEqual([]);
});

// The client and the server share code only through src/shared. A client test
// can start the real server, and the server serves the page of the client.
const SERVER = join(SRC, 'server');

// The other side of a file, or null for a file in neither.
function otherSide(from: string) {
  if (from.endsWith('.test.ts')) return null;
  if (within(from, CLIENT)) return SERVER;
  return within(from, SERVER) ? CLIENT : null;
}

function crossImports() {
  const cross: string[] = [];
  for (const from of sourceFiles(SRC)) {
    const other = otherSide(from);
    if (other === null) continue;
    for (const m of readFileSync(from, 'utf8').matchAll(IMPORT)) {
      const spec = m.groups?.spec ?? '';
      if (spec.startsWith('@/') && within(join(SRC, spec.slice(2)), other)) {
        cross.push(`${relative(SRC, from)} -> ${spec}`);
      }
    }
  }
  return cross.toSorted();
}

test('the client and the server do not import each other', () => {
  expect(crossImports()).toEqual(['server/browser.ts -> @/client/index.html']);
});

// A context with an entry point. A file outside it imports only its index.ts,
// or its testing.ts in a test.
const CONTEXTS = ['server/books', 'server/citations'].map((c) => join(SRC, c));

// The context that `to` is in, when `from` is outside it.
function enteredContext(from: string, to: string | null) {
  if (to === null) return null;
  const context = CONTEXTS.find((c) => within(to, c));
  return context === undefined || within(from, context) ? null : context;
}

function pastEntries() {
  const past: string[] = [];
  for (const from of sourceFiles(SRC)) {
    for (const m of readFileSync(from, 'utf8').matchAll(IMPORT)) {
      const to = resolved(from, m.groups?.spec ?? '');
      const context = enteredContext(from, to);
      if (to === null || context === null) continue;
      const rest = relative(context, to);
      if (rest !== 'index.ts' && rest !== 'testing.ts') {
        past.push(`${relative(SRC, from)} -> ${relative(SRC, to)}`);
      }
    }
  }
  return past.toSorted();
}

test('a file outside a context imports only its entry point', () => {
  expect(pastEntries()).toEqual([]);
});
