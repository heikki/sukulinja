// The client keeps its screens in a tree of folders. The tree follows the
// components on the screen. The root component is in client/index.ts. A part
// is a folder whose index.ts registers a component. A part can hold more
// parts, as a component holds other components. Code that two or more parts
// use goes to client/common.
//
// A file in a part imports only from its own part, from the parts under it and
// from client/common. The files in the root of client can import all parts. A
// file in client/common imports no part.

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';

import {
  CLIENT,
  createRule,
  fileOf,
  onImports,
  resolved,
  SRC,
  within
} from './helpers.ts';

const COMMON = join(CLIENT, 'common');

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

export default createRule({
  name: 'client-parts',
  meta: {
    type: 'problem',
    docs: {
      description: 'A part imports only its own parts and client/common.'
    },
    messages: {
      part:
        'A file in the part "{{part}}" imports only from that part, from ' +
        'the parts under it and from client/common. Move the shared code ' +
        'to client/common.',
      common: 'A file in client/common does not import a part.'
    },
    schema: []
  },
  defaultOptions: [],
  create(context) {
    const from = fileOf(context);
    if (!within(from, CLIENT)) return {};
    return onImports((source, spec) => {
      const to = resolved(from, spec);
      if (to === null || !within(to, CLIENT) || within(to, COMMON)) return;
      if (within(from, COMMON)) {
        context.report({ node: source, messageId: 'common' });
        return;
      }
      const part = partOf(from);
      if (within(to, part)) return;
      context.report({
        node: source,
        messageId: 'part',
        data: { part: relative(SRC, part) }
      });
    });
  }
});
