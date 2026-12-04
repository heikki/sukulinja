import love from 'eslint-config-love';

import sukulinja from './test/eslint/plugin.ts';

export default [
  {
    ignores: [
      '**/dist/**',
      '**/node_modules/**',
      'build/**',
      '**/.hutch/**',
      'scratch-*'
    ]
  },
  {
    ...love,
    files: ['**/*.js', '**/*.ts', '**/*.tsx'],
    // These rules never checked the chart build code, and it breaks some of
    // them. The project rules below check it.
    ignores: ['src/**/build/**'],
    rules: {
      ...love.rules,
      '@typescript-eslint/explicit-function-return-type': 'off',
      '@typescript-eslint/no-magic-numbers': 'off',
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/no-unsafe-type-assertion': 'off',
      '@typescript-eslint/prefer-destructuring': 'off',
      '@typescript-eslint/promise-function-async': 'off',
      'func-style': ['error', 'declaration'],
      'no-console': 'off',
      'no-plusplus': 'off',
      // Bun refuses .only in CI, also when no test calls it.
      'no-restricted-properties': [
        'error',
        ...['describe', 'it', 'test'].map((object) => ({
          object,
          property: 'only',
          message: 'Bun refuses .only in CI.'
        }))
      ],
      'max-lines': [
        'error',
        { max: 500, skipBlankLines: true, skipComments: true }
      ],
      'require-unicode-regexp': 'off'
    }
  },
  {
    files: ['src/**/*.ts'],
    languageOptions: { parser: love.languageOptions.parser },
    plugins: { sukulinja },
    rules: {
      'sukulinja/client-parts': 'error',
      'sukulinja/client-server-apart': 'error',
      'sukulinja/context-entry-point': 'error',
      'sukulinja/relative-import-down': 'error',
      'sukulinja/side-effect-import-order': 'error'
    }
  },
  {
    files: ['**/*.js', '**/*.ts'],
    languageOptions: { parser: love.languageOptions.parser },
    plugins: { sukulinja },
    rules: { 'sukulinja/no-parent-import': 'error' }
  }
];
