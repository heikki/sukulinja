import love from 'eslint-config-love';

export default [
  {
    ignores: [
      '**/dist/**',
      '**/node_modules/**',
      '**/build/**',
      '**/.hutch/**',
      'scratch-*'
    ]
  },
  {
    ...love,
    files: ['**/*.js', '**/*.ts', '**/*.tsx'],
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
      'max-lines': [
        'error',
        { max: 500, skipBlankLines: true, skipComments: true }
      ],
      'require-unicode-regexp': 'off'
    }
  },
  {
    // Other code uses the Citations through their index.ts. Tests use them
    // through testing.ts.
    files: ['src/**/*.ts'],
    ignores: ['src/server/citations/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: 'citations/(?!testing$)',
              message:
                'Import the Citations from citations (index.ts), or citations/testing in a test.'
            }
          ]
        }
      ]
    }
  },
  {
    // Inside the Citations, code uses the MyHeritage references through
    // myheritage/index.ts. The import of a MyHeritage export needs them
    // (ADR-0030).
    files: ['src/server/citations/**/*.ts'],
    ignores: [
      'src/server/citations/myheritage/**',
      'src/server/citations/**/*.test.ts',
      'src/server/citations/**/test-*.ts',
      'src/server/citations/testing.ts'
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: 'myheritage/',
              message:
                "Import MyHeritage's references from myheritage (its index.ts)."
            }
          ]
        }
      ]
    }
  },
  {
    // Many components use these shared parts. A shared part imports only other
    // shared parts, so no component folders import each other in a cycle.
    files: [
      'src/client/components/{archive-search,ask,box-stage,context-menu,corner-panel,line-field,person-search,side-dock}/**/*.ts'
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex:
                '^\\.\\./(?!(archive-search|ask|box-stage|context-menu|corner-panel|line-field|person-search|side-dock)(/|$))',
              message:
                'A shared part imports only other shared parts. Move the code that it needs into a shared part, or into client/state.'
            },
            {
              regex: '^@/client/components/',
              message: 'Import a component folder by its relative path.'
            }
          ]
        }
      ]
    }
  }
];
