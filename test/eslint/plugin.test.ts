import { afterAll, describe, expect, it } from 'bun:test';
import { join } from 'node:path';

import { RuleTester, type RunTests } from '@typescript-eslint/rule-tester';
import type { RuleModule } from '@typescript-eslint/utils/ts-eslint';

import plugin from './plugin.ts';
import { SRC } from './rules/helpers.ts';

RuleTester.afterAll = afterAll;
RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester();

// The names of the rules that have tests.
const tested: string[] = [];

function run<M extends string>(
  name: string,
  rule: RuleModule<M>,
  cases: RunTests<M, []>
) {
  tested.push(name);
  tester.run(name, rule, cases);
}

/**
 * A test case for a file at `path` under src.
 */
function at(path: string, code: string) {
  return { filename: join(SRC, path), code };
}

/**
 * A test case that expects one error with `messageId`. The `output` is the code
 * after the fix.
 */
function wrong<M extends string>(
  path: string,
  code: string,
  messageId: M,
  output?: string
) {
  return { ...at(path, code), errors: [{ messageId }], output: output ?? null };
}

run('client-parts', plugin.rules['client-parts'], {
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
});

run('relative-import-down', plugin.rules['relative-import-down'], {
  valid: [at('client/dataset-screen/x.ts', "import '@/client/common/ui';")],
  invalid: [
    wrong(
      'client/dataset-screen/x.ts',
      "import { a } from '@/client/dataset-screen/chart/keys';",
      'relative',
      "import { a } from './chart/keys';"
    )
  ]
});

run('no-parent-import', plugin.rules['no-parent-import'], {
  valid: [at('client/dataset-screen/x.ts', "import './chart';")],
  invalid: [
    wrong(
      'client/dataset-screen/chart/x.ts',
      "export * from '../find-person';",
      'parent',
      "export * from '@/client/dataset-screen/find-person';"
    ),
    wrong('server/x.ts', "import p from '../../package.json';", 'outside'),
    wrong(
      '../test/e2e/x.ts',
      "import { a } from '../served-dataset';",
      'parent',
      "import { a } from '@test/served-dataset';"
    )
  ]
});

run('client-server-apart', plugin.rules['client-server-apart'], {
  valid: [
    at('client/x.ts', "import '@/shared/types/tree';"),
    at('client/x.test.ts', "import '@/server/server';")
  ],
  invalid: [
    wrong('client/x.ts', "import '@/server/server';", 'cross'),
    wrong('server/x.ts', "import '@/client/common/ui';", 'cross')
  ]
});

run('context-entry-point', plugin.rules['context-entry-point'], {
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
});

run('side-effect-import-order', plugin.rules['side-effect-import-order'], {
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
});

it('tests each rule of the plugin', () => {
  expect(tested.toSorted()).toEqual(Object.keys(plugin.rules).toSorted());
});
