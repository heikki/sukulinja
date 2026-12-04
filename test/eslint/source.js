// The rules of the plugin share these helpers. The helpers find the files that
// an import path in src names.

import { existsSync, realpathSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';

/** @typedef {import('estree').Literal} Literal */
/**
 * @typedef {import('estree').ImportDeclaration
 *   | import('estree').ExportNamedDeclaration
 *   | import('estree').ExportAllDeclaration
 *   | import('estree').ImportExpression} ImportNode
 */

export const SRC = realpathSync(join(import.meta.dirname, '..', '..', 'src'));
export const CLIENT = join(SRC, 'client');
export const COMMON = join(CLIENT, 'common');
export const SERVER = join(SRC, 'server');

/**
 * The real path of the file that ESLint checks. A link in the path can give
 * another name for the same folder, and then SRC does not match.
 * @param {import('eslint').Rule.RuleContext} context
 */
export function fileOf(context) {
  try {
    return realpathSync(context.filename);
  } catch {
    // The editor can check a file that is not on the disk yet.
    return context.filename;
  }
}

/**
 * True when `path` is `dir` or is under it.
 * @param {string} path
 * @param {string} dir
 */
export function within(path, dir) {
  return path === dir || path.startsWith(`${dir}/`);
}

/**
 * The path that `spec` names, before the file is found.
 * @param {string} from
 * @param {string} spec
 */
export function target(from, spec) {
  return spec.startsWith('@/')
    ? join(SRC, spec.slice(2))
    : normalize(join(dirname(from), spec));
}

/**
 * The file that `spec` imports, or null for a package or a missing file.
 * @param {string} from
 * @param {string} spec
 * @returns {string | null}
 */
export function resolved(from, spec) {
  if (!spec.startsWith('@/') && !spec.startsWith('.')) return null;
  // An import can name a TypeScript file with the ".js" extension.
  const base = target(from, spec).replace(/\.js$/, '');
  return (
    [`${base}.ts`, join(base, 'index.ts'), base].find((p) => existsSync(p)) ??
    null
  );
}

/**
 * The visitors that give each import of a file to `check`. An import is an
 * import or an export with "from", or a call of import() with a string.
 * @param {(source: Literal, spec: string) => void} check
 * @returns {import('eslint').Rule.RuleListener}
 */
export function onImports(check) {
  /** @param {ImportNode} node */
  function visit(node) {
    const source = node.source;
    if (source?.type !== 'Literal' || typeof source.value !== 'string') return;
    check(source, source.value);
  }
  return {
    ImportDeclaration: visit,
    ExportNamedDeclaration: visit,
    ExportAllDeclaration: visit,
    ImportExpression: visit
  };
}

/**
 * A fix that puts `spec` in place of the path in `source`.
 * @param {Literal} source
 * @param {string} spec
 * @returns {import('eslint').Rule.ReportFixer}
 */
export function replaceSpec(source, spec) {
  const quote = source.raw?.[0] ?? "'";
  return (fixer) => fixer.replaceText(source, `${quote}${spec}${quote}`);
}
