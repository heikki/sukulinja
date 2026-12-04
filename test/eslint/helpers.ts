// The rules of the plugin share these helpers. The helpers find the files that
// an import path in src names.

import { existsSync, realpathSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';

import {
  AST_NODE_TYPES,
  ESLintUtils,
  type TSESLint,
  type TSESTree
} from '@typescript-eslint/utils';

type ImportNode =
  | TSESTree.ImportDeclaration
  | TSESTree.ExportNamedDeclaration
  | TSESTree.ExportAllDeclaration
  | TSESTree.ImportExpression;

/** The function that makes each rule. It links each rule to its source. */
export const createRule = ESLintUtils.RuleCreator(
  (name) =>
    `https://github.com/heikki/sukulinja/blob/master/test/eslint/rule-${name}.ts`
);

export const ROOT = realpathSync(join(import.meta.dirname, '..', '..'));
export const SRC = join(ROOT, 'src');
export const TEST = join(ROOT, 'test');
export const CLIENT = join(SRC, 'client');
export const COMMON = join(CLIENT, 'common');
export const SERVER = join(SRC, 'server');

/**
 * The real path of the file that ESLint checks. A link in the path can give
 * another name for the same folder, and then SRC does not match.
 */
export function fileOf(
  context: Readonly<TSESLint.RuleContext<string, unknown[]>>
) {
  try {
    return realpathSync(context.filename);
  } catch {
    // The editor can check a file that is not on the disk yet.
    return context.filename;
  }
}

/**
 * True when `path` is `dir` or is under it.
 */
export function within(path: string, dir: string) {
  return path === dir || path.startsWith(`${dir}/`);
}

/**
 * The path that `spec` names, before the file is found.
 */
export function target(from: string, spec: string) {
  return spec.startsWith('@/')
    ? join(SRC, spec.slice(2))
    : normalize(join(dirname(from), spec));
}

/**
 * The file that `spec` imports, or null for a package or a missing file.
 */
export function resolved(from: string, spec: string): string | null {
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
 */
export function onImports(
  check: (source: TSESTree.StringLiteral, spec: string) => void
): TSESLint.RuleListener {
  function visit(node: ImportNode) {
    const source = node.source;
    if (source?.type !== AST_NODE_TYPES.Literal) return;
    if (typeof source.value !== 'string') return;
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
 */
export function replaceSpec(
  source: TSESTree.StringLiteral,
  spec: string
): TSESLint.ReportFixFunction {
  const quote = source.raw[0] ?? "'";
  return (fixer) => fixer.replaceText(source, `${quote}${spec}${quote}`);
}
