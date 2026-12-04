// A relative path goes only down the tree. A file in another folder, also a
// parent folder, takes the "@/" path.

import { relative } from 'node:path';

import {
  createRule,
  fileOf,
  onImports,
  replaceSpec,
  SRC,
  target,
  within
} from '../source.ts';

export default createRule({
  name: 'no-parent-import',
  meta: {
    type: 'suggestion',
    docs: {
      description: 'A file imports up the tree only by an "@/" path.'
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
    if (!within(from, SRC)) return {};
    return onImports((source, spec) => {
      if (spec !== '..' && !spec.startsWith('../')) return;
      const to = target(from, spec);
      if (!within(to, SRC)) {
        context.report({ node: source, messageId: 'outside' });
        return;
      }
      const up = `@/${relative(SRC, to)}`;
      context.report({
        node: source,
        messageId: 'parent',
        data: { spec: up },
        fix: replaceSpec(source, up)
      });
    });
  }
});
