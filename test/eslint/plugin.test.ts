import { describe, expect, it } from 'bun:test';
import { join } from 'node:path';

import { trusted } from '@/shared/trusted';

import plugin from './plugin';
import { SRC } from './rules/helpers';

// The tests give each case to bun lint on stdin. They turn on only the rule
// under test and read the result as JSON.

type Fix = { range: [number, number]; text: string };
type Message = { ruleId: string | null; messageId?: string; fix?: Fix };

type Case = { filename: string; code: string };
type Wrong<M extends string> = Case & {
  errors: { messageId: M }[];
  output: string | null;
};

// The names of the rules that have tests.
const tested: string[] = [];

/**
 * The problems that the rule `name` finds in the case.
 */
async function lint(name: string, { filename, code }: Case) {
  const proc = Bun.spawn(
    [
      process.execPath,
      'lint',
      '--no-script',
      '--no-type-aware',
      '--rule',
      'sukulinja/*: off',
      '--rule',
      `sukulinja/${name}: error`,
      '--stdin',
      `--stdin-filename=${filename}`,
      '--format=json'
    ],
    {
      cwd: join(SRC, '..'),
      stdin: new Blob([code]),
      stdout: 'pipe',
      stderr: 'ignore'
    }
  );
  const out = await new Response(proc.stdout).text();
  await proc.exited;
  const [result] = trusted<{ messages: Message[] }[]>(JSON.parse(out));
  return (result?.messages ?? []).filter(
    (m) => m.ruleId === `sukulinja/${name}`
  );
}

/**
 * The code after the fixes of `messages`. The fixes do not overlap.
 */
function fixed(code: string, messages: Message[]) {
  const fixes = messages.flatMap((m) => (m.fix === undefined ? [] : [m.fix]));
  return fixes
    .toSorted((a, b) => b.range[0] - a.range[0])
    .reduce(
      (text, { range: [start, end], text: put }) =>
        text.slice(0, start) + put + text.slice(end),
      code
    );
}

function run<M extends string>(
  name: string,
  cases: { valid: Case[]; invalid: Wrong<M>[] }
) {
  tested.push(name);
  describe(name, () => {
    it.each(cases.valid)('accepts $code', async (c) => {
      expect(await lint(name, c)).toEqual([]);
    });
    it.each(cases.invalid)('refuses $code', async (c) => {
      const messages = await lint(name, c);
      expect(messages.map((m) => m.messageId)).toEqual(
        c.errors.map((e) => e.messageId)
      );
      const output = fixed(c.code, messages);
      expect(output).toBe(c.output ?? c.code);
    });
  });
}

/**
 * A test case for a file at `path` under src.
 */
function at(path: string, code: string): Case {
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
): Wrong<M> {
  return { ...at(path, code), errors: [{ messageId }], output: output ?? null };
}

run('client-parts', {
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

run('relative-import-down', {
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

run('no-parent-import', {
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

run('client-server-apart', {
  valid: [
    at('client/x.ts', "import '@/shared/types/tree';"),
    at('client/x.test.ts', "import '@/server/server';")
  ],
  invalid: [
    wrong('client/x.ts', "import '@/server/server';", 'cross'),
    wrong('server/x.ts', "import '@/client/common/ui';", 'cross')
  ]
});

run('context-entry-point', {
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

run('side-effect-import-order', {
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
