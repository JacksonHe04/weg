import js from '@eslint/js'
import { defineConfig } from 'eslint/config'
import hooks from 'eslint-plugin-react-hooks'
import globals from 'globals'
import ts from 'typescript-eslint'

const source = [
  'src/{app,features,shared,engine}/**/*.{ts,tsx}',
  'src/platform/{session,world,moments}/**/*.ts',
  'src/platform/{input,mobileControls,world}.ts',
]
const noNode = { group: ['node:*'], message: 'Node APIs belong in tools.' }

export default defineConfig(
  {
    files: [...source, 'tools/tests/**/*.ts'],
    extends: [js.configs.recommended, ts.configs.recommended],
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      'prefer-const': ['error', { ignoreReadBeforeAssign: true }],
    },
  },
  {
    files: source,
    extends: [hooks.configs.flat.recommended],
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
      'no-restricted-imports': ['error', { patterns: [noNode] }],
    },
  },
  {
    files: ['src/app/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            noNode,
            { regex: '(?:^|/)features/[^/]+/(?!index(?:\\.[jt]sx?)?$)', message: 'Use the public feature entry.' },
          ],
        },
      ],
    },
  },
  {
    files: ['tools/*.mjs', 'tools/tests/**/*.mjs', 'eslint.config.mjs', 'vite.config.js'],
    extends: [js.configs.recommended],
    languageOptions: { globals: globals.node },
  },
)
