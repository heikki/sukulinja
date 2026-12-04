// The client and the server share code only through src/shared. A test is
// free of this rule: a client test can start the real server.

import { join } from 'node:path';

import {
  CLIENT,
  createRule,
  fileOf,
  onImports,
  SRC,
  target,
  within
} from './helpers.ts';

const SERVER = join(SRC, 'server');

/**
 * Find the other side of a file. A file in neither side has no other side.
 */
function otherSide(from: string) {
  if (from.endsWith('.test.ts')) return null;
  if (within(from, CLIENT)) return SERVER;
  return within(from, SERVER) ? CLIENT : null;
}

export default createRule({
  name: 'client-server-apart',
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
  defaultOptions: [],
  create(context) {
    const from = fileOf(context);
    const other = otherSide(from);
    if (other === null) return {};
    return onImports((source, spec) => {
      if (!spec.startsWith('@/') || !within(target(from, spec), other)) return;
      context.report({ node: source, messageId: 'cross' });
    });
  }
});
