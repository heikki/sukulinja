// An import of a file under the folder of the importer is relative, as
// "./chart". An "@/" path is for a file in another branch of the tree.

import { dirname, relative } from 'node:path';

import {
  createRule,
  fileOf,
  onImports,
  replaceSpec,
  SRC,
  target,
  within
} from './helpers.ts';

export default createRule({
  name: 'relative-import-down',
  meta: {
    type: 'suggestion',
    docs: {
      description:
        'A file imports the files under its folder by a relative path.'
    },
    fixable: 'code',
    messages: {
      relative:
        'The import is under the folder of this file. Use the relative ' +
        'path "{{spec}}".'
    },
    schema: []
  },
  defaultOptions: [],
  create(context) {
    const from = fileOf(context);
    if (!within(from, SRC)) return {};
    const dir = dirname(from);
    return onImports((source, spec) => {
      if (!spec.startsWith('@/')) return;
      const to = target(from, spec);
      if (!to.startsWith(`${dir}/`)) return;
      const down = `./${relative(dir, to)}`;
      context.report({
        node: source,
        messageId: 'relative',
        data: { spec: down },
        fix: replaceSpec(source, down)
      });
    });
  }
});
