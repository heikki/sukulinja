// The client and the server share code only through src/shared. A test is
// free of this rule: a client test can start the real server.

import type { Rule } from 'eslint';

import {
  CLIENT,
  fileOf,
  onImports,
  SERVER,
  target,
  within
} from '../source.ts';

/**
 * Find the other side of a file. A file in neither side has no other side.
 */
function otherSide(from: string) {
  if (from.endsWith('.test.ts')) return null;
  if (within(from, CLIENT)) return SERVER;
  return within(from, SERVER) ? CLIENT : null;
}

const rule: Rule.RuleModule = {
  meta: {
    type: 'problem',
    docs: {
      description: 'The client and the server do not import each other.'
    },
    messages: {
      cross:
        'The client and the server do not import each other. Put the ' +
        'shared code in src/shared.'
    },
    schema: []
  },
  create(context) {
    const from = fileOf(context);
    const other = otherSide(from);
    if (other === null) return {};
    return onImports((source, spec) => {
      if (!spec.startsWith('@/') || !within(target(from, spec), other)) return;
      context.report({ node: source, messageId: 'cross' });
    });
  }
};

export default rule;
