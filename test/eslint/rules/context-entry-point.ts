// Some contexts have an entry point. A file outside such a context imports
// only its index.ts, or its testing.ts in a test.

import { join, relative } from 'node:path';

import type { Rule } from 'eslint';

import { fileOf, onImports, resolved, SRC, within } from '../source.ts';

const CONTEXTS = ['server/books', 'server/citations'].map((c) => join(SRC, c));
const ENTRY_POINTS = new Set(['index.ts', 'testing.ts']);

const rule: Rule.RuleModule = {
  meta: {
    type: 'problem',
    docs: {
      description: 'A file outside a context imports only its entry point.'
    },
    messages: {
      past:
        'A file outside "{{context}}" imports only its index.ts, or its ' +
        'testing.ts in a test. Export the name from the entry point.'
    },
    schema: []
  },
  create(context) {
    const from = fileOf(context);
    const contexts = CONTEXTS.filter((c) => !within(from, c));
    if (contexts.length === 0) return {};
    return onImports((source, spec) => {
      const to = resolved(from, spec);
      if (to === null) return;
      const entered = contexts.find((c) => within(to, c));
      if (entered === undefined || ENTRY_POINTS.has(relative(entered, to))) {
        return;
      }
      context.report({
        node: source,
        messageId: 'past',
        data: { context: relative(SRC, entered) }
      });
    });
  }
};

export default rule;
