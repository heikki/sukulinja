import { describe, it } from 'bun:test';
import { join } from 'node:path';

import { RuleTester } from 'eslint';
import love from 'eslint-config-love';

import plugin from './plugin.js';
import { SRC } from './source.js';

RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

const tester = new RuleTester({
  languageOptions: { parser: love.languageOptions?.parser }
});

/**
 * A test case for a file at `path` under src.
 * @param {string} path
 * @param {string} code
 */
function at(path, code) {
  return { filename: join(SRC, path), code };
}

/**
 * A test case that expects one error with `messageId`.
 * @param {string} path
 * @param {string} code
 * @param {string} messageId
 * @param {string} [output] The code after the fix.
 */
function wrong(path, code, messageId, output) {
  return { ...at(path, code), errors: [{ messageId }], output: output ?? null };
}

/**
 * @typedef {object} Cases
 * @property {import('eslint').RuleTester.ValidTestCase[]} valid
 * @property {import('eslint').RuleTester.InvalidTestCase[]} invalid
 */

/** @type {Record<string, Cases | undefined>} */
const RULES = {
  'client-parts': {
    valid: [
      at('client/index.ts', "import '@/client/dataset-screen/chart';"),
      at('client/dataset-screen/x.ts', "import '@/client/common/ui/bytes';"),
      at('client/dataset-screen/x.ts', "import './chart';"),
      at('client/dataset-screen/chart/x.ts', "import '@/shared/types/tree';")
    ],
    invalid: [
      wrong(
        'client/dataset-screen/chart/x.ts',
        "import '@/client/dataset-screen/find-person';",
        'part'
      ),
      wrong(
        'client/common/state/x.ts',
        "import '@/client/dataset-list';",
        'common'
      )
    ]
  },
  'relative-import-down': {
    valid: [at('client/dataset-screen/x.ts', "import '@/client/common/ui';")],
    invalid: [
      wrong(
        'client/dataset-screen/x.ts',
        "import { a } from '@/client/dataset-screen/chart/keys';",
        'relative',
        "import { a } from './chart/keys';"
      )
    ]
  },
  'no-parent-import': {
    valid: [at('client/dataset-screen/x.ts', "import './chart';")],
    invalid: [
      wrong(
        'client/dataset-screen/chart/x.ts',
        "export * from '../find-person';",
        'parent',
        "export * from '@/client/dataset-screen/find-person';"
      ),
      wrong('server/x.ts', "import p from '../../package.json';", 'outside')
    ]
  },
  'client-server-apart': {
    valid: [
      at('client/x.ts', "import '@/shared/types/tree';"),
      at('client/x.test.ts', "import '@/server/server';")
    ],
    invalid: [
      wrong('client/x.ts', "import '@/server/server';", 'cross'),
      wrong('server/x.ts', "import '@/client/common/ui';", 'cross')
    ]
  },
  'context-entry-point': {
    valid: [
      at('server/x.ts', "import '@/server/citations';"),
      at('server/x.test.ts', "import '@/server/citations/testing';"),
      at('server/citations/x.ts', "import './citations';")
    ],
    invalid: [
      wrong('server/x.ts', "import '@/server/citations/citations';", 'past'),
      wrong('server/x.ts', "await import('@/server/books/images');", 'past'),
      wrong('server/x.ts', "import '@/server/books/images.js';", 'past')
    ]
  },
  'side-effect-import-order': {
    valid: [
      at(
        'client/x.ts',
        "import { a } from '@/x';\nimport './y';\nimport { b } from './z';"
      ),
      at('client/x.ts', "import type {} from './y';\nimport { a } from '@/x';")
    ],
    invalid: [
      wrong('client/x.ts', "import './y';\nimport { a } from '@/x';", 'late')
    ]
  }
};

for (const [name, rule] of Object.entries(plugin.rules)) {
  const cases = RULES[name];
  if (cases === undefined) throw new Error(`The rule ${name} has no tests.`);
  tester.run(name, rule, cases);
}
