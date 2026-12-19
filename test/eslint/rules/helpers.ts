// The rules of the plugin share these helpers. The helpers find the files that
// an import path in src names.

import { existsSync, realpathSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';

import { AST_NODE_TYPES, type TSESTree } from '@typescript-eslint/types';

type ImportNode =
  | TSESTree.ImportDeclaration
  | TSESTree.ExportNamedDeclaration
  | TSESTree.ExportAllDeclaration
  | TSESTree.ImportExpression;

// bun lint gives a rule the same context as ESLint. These types hold only the
// parts of the context that the rules use.

/** The visitors of a rule. Each visitor gets the nodes of one type. */
export type RuleListener = {
  [T in AST_NODE_TYPES]?: (node: Extract<TSESTree.Node, { type: T }>) => void;
};

/** The object that makes the changes of a fix. */
export type RuleFixer = {
  replaceText: (node: TSESTree.Node, text: string) => unknown;
};

/** A fix gives the changes to the fixer. */
export type ReportFixFunction = (fixer: RuleFixer) => unknown;

/** The context that a rule gets for each file. */
export type RuleContext<M extends string> = {
  filename: string;
  sourceCode: { getText: (node: TSESTree.Node) => string };
  report: (report: {
    node: TSESTree.Node;
    messageId: M;
    data?: Record<string, string>;
    fix?: ReportFixFunction;
  }) => void;
};

/** A rule of the plugin. */
export type Rule<M extends string> = {
  meta: {
    type: 'problem' | 'suggestion';
    docs: { description: string; url?: string };
    fixable?: 'code';
    messages: Record<M, string>;
    schema: [];
  };
  create: (context: RuleContext<M>) => RuleListener;
};

/** The function that makes each rule. It links each rule to its source. */
export function createRule<M extends string>({
  name,
  meta,
  create
}: Rule<M> & { name: string }): Rule<M> {
  const url = `https://github.com/heikki/sukulinja/blob/master/test/eslint/rules/${name}.ts`;
  return { meta: { ...meta, docs: { ...meta.docs, url } }, create };
}

export const SRC = realpathSync(
  join(import.meta.dirname, '..', '..', '..', 'src')
);
export const CLIENT = join(SRC, 'client');

/**
 * The real path of the file that ESLint checks. A link in the path can give
 * another name for the same folder, and then SRC does not match.
 */
export function fileOf(context: { filename: string }) {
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
): RuleListener {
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
): ReportFixFunction {
  const quote = source.raw[0] ?? "'";
  return (fixer) => fixer.replaceText(source, `${quote}${spec}${quote}`);
}
