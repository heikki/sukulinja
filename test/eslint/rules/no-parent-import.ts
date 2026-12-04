// A relative path goes only down the tree. A file in another folder, also a
// parent folder, takes the "@/" path. A file under test takes the "@test/"
// path. This rule applies to all files of the project.

import { dirname, join, relative } from 'node:path';

import {
  createRule,
  fileOf,
  onImports,
  replaceSpec,
  SRC,
  target,
  within
} from './helpers.ts';

const TEST = join(dirname(SRC), 'test');

// The path of `to` with an alias, or null when no alias reaches it.
function aliasOf(to: string) {
  if (within(to, SRC)) return `@/${relative(SRC, to)}`;
  if (within(to, TEST)) return `@test/${relative(TEST, to)}`;
  return null;
}

export default createRule({
  name: 'no-parent-import',
  meta: {
    type: 'suggestion',
    docs: {
      description:
        'A file imports up the tree only by an "@/" or an "@test/" path.'
    },
    fixable: 'code',
    messages: {
      parent: 'A relative path goes only down the tree. Use "{{spec}}".',
      outside: 'A relative path goes only down the tree.'
    },
    schema: []
  },
  defaultOptions: [],
  create(context) {
    const from = fileOf(context);
    return onImports((source, spec) => {
      if (spec !== '..' && !spec.startsWith('../')) return;
      const up = aliasOf(target(from, spec));
      if (up === null) {
        context.report({ node: source, messageId: 'outside' });
        return;
      }
      context.report({
        node: source,
        messageId: 'parent',
        data: { spec: up },
        fix: replaceSpec(source, up)
      });
    });
  }
});
